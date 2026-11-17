import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '#lib/api/client.js';
import { GUIDED_START_NOTHING_PENDING_LINE } from '#lib/onboarding/guided-start-steps.js';

// The singleton refuses to memoise outside a browser, so the flag has to be
// steerable to cover both halves of that guard.
const envMock = vi.hoisted(() => ({ browser: true }));
vi.mock('$app/env', () => ({
	get browser() {
		return envMock.browser;
	}
}));

const {
	CELEBRATION_MS,
	createGuidedStartStore,
	guidedStart,
	peekGuidedStartSnapshot,
	resetGuidedStart
} = await import('#lib/onboarding/guided-start.svelte.js');

const request = vi.fn();
const api = { request } as unknown as ApiClient;

/** Lets microtasks (and therefore an in-flight `refresh`) settle. */
const flush = () =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, 0);
	});

/**
 * A clock the store is handed instead of `setTimeout`, so the 5-minute cap is
 * a test that runs in milliseconds rather than one nobody ever waits for.
 */
function fakeClock() {
	let now = 0;
	let seq = 0;
	const timers = new Map<number, { at: number; fn: () => void }>();

	return {
		now: () => now,
		schedule: (fn: () => void, ms: number): number => {
			const id = ++seq;
			timers.set(id, { at: now + ms, fn });
			return id;
		},
		cancel: (handle: unknown) => {
			timers.delete(handle as number);
		},
		get pending() {
			return timers.size;
		},
		async advance(ms: number) {
			const target = now + ms;
			for (;;) {
				const due = [...timers.entries()]
					.filter(([, timer]) => timer.at <= target)
					.sort((a, b) => a[1].at - b[1].at)[0];
				if (!due) break;
				now = due[1].at;
				timers.delete(due[0]);
				due[1].fn();
				await flush();
			}
			now = target;
			await flush();
		}
	};
}

function fakeTelemetry() {
	const events: Array<{ event: string; props?: Record<string, unknown> }> = [];
	return {
		events,
		names: () => events.map((entry) => entry.event),
		last: (name: string) => events.findLast((entry) => entry.event === name),
		capture(event: string, props?: Record<string, unknown>) {
			events.push({ event, props });
		}
	};
}

interface ServerState {
	firstCaptureCompleted?: boolean;
	firstKBCompileCompleted?: boolean;
	firstQueryCompleted?: boolean;
	guidedStartDismissedAt?: string | null;
	pendingFiles?: number;
}

/** Records the clock reading of every onboarding GET, so the schedule is assertable. */
function serve(initial: ServerState, clock: { now: () => number }) {
	const state: ServerState = { pendingFiles: 1, ...initial };
	const reads: number[] = [];
	request.mockImplementation(
		async (path: string, options?: { method?: string; body?: Record<string, unknown> }) => {
			if (path === '/v1/onboarding' && (options?.method ?? 'GET') === 'GET') {
				reads.push(clock.now());
				return { ...state };
			}
			if (path === '/v1/onboarding' && options?.method === 'PATCH') {
				const dismissed = options.body?.guidedStartDismissed;
				if (dismissed !== undefined) {
					state.guidedStartDismissedAt = dismissed ? '2026-09-17T12:00:00Z' : null;
				}
				return { ...state };
			}
			if (path === '/v1/memory-compile/pending') return { pendingFiles: state.pendingFiles ?? 0 };
			throw new Error(`unexpected path ${path}`);
		}
	);
	return { state, reads };
}

function makeStore(initial: ServerState = {}) {
	const clock = fakeClock();
	const telemetry = fakeTelemetry();
	const server = serve(initial, clock);
	const store = createGuidedStartStore({
		api,
		telemetry,
		now: clock.now,
		schedule: clock.schedule,
		cancel: clock.cancel
	});
	return { store, clock, telemetry, server };
}

describe('guided start store', () => {
	beforeEach(() => {
		request.mockReset();
	});

	it('renders nothing until the first read lands, then shows a fresh account', async () => {
		const { store } = makeStore();

		expect(store.visible).toBe(false);

		await store.load();

		expect(store.visible).toBe(true);
		expect(store.progress).toMatchObject({ completed: 0, total: 3 });
	});

	it('refreshes before starting and skips ahead past a latched step', async () => {
		const { store, telemetry } = makeStore({ firstCaptureCompleted: true });
		await store.load();

		await store.startStep('save_memory');

		expect(store.activeStep?.id).toBe('sync_learn');
		expect(telemetry.last('web_guided_start_step_started')?.props).toEqual({
			step: 'sync_learn',
			source: 'auto'
		});
	});

	it('polls at 1, 2, 4, 8 then every 10 seconds', async () => {
		const { store, clock, server } = makeStore();
		await store.load();
		const before = server.reads.length;

		await store.startStep('save_memory');
		const startedAt = clock.now();
		await clock.advance(45_000);

		const pollsAfterStart = server.reads.slice(before + 1).map((at) => at - startedAt);
		expect(pollsAfterStart).toEqual([1_000, 3_000, 7_000, 15_000, 25_000, 35_000, 45_000]);
	});

	it('gives up after five minutes and closes the step quietly', async () => {
		const { store, clock, telemetry } = makeStore();
		await store.load();
		await store.startStep('save_memory');

		await clock.advance(299_000);
		expect(store.activeStep?.id).toBe('save_memory');

		await clock.advance(1_000);

		expect(store.activeStep).toBeNull();
		expect(telemetry.last('web_guided_start_step_timed_out')?.props).toEqual({
			step: 'save_memory',
			elapsed_ms: 300_000
		});
		// Nothing is left ticking once the step is closed.
		expect(clock.pending).toBe(0);
	});

	it('completes the step when the server latches it, and stops polling', async () => {
		const { store, clock, telemetry, server } = makeStore();
		await store.load();
		await store.startStep('save_memory');

		server.state.firstCaptureCompleted = true;
		await clock.advance(1_000);

		expect(store.activeStep).toBeNull();
		expect(clock.pending).toBe(0);
		expect(telemetry.last('web_guided_start_step_completed')?.props).toEqual({
			step: 'save_memory',
			elapsed_ms: 1_000,
			// Nothing in this tab corroborated it.
			completed_elsewhere: true
		});
	});

	it('polls immediately on a local signal and does not call it completed elsewhere', async () => {
		const { store, clock, telemetry, server } = makeStore();
		await store.load();
		await store.startStep('save_memory');

		server.state.firstCaptureCompleted = true;
		await store.noteLocalAction();

		expect(store.activeStep).toBeNull();
		expect(telemetry.last('web_guided_start_step_completed')?.props).toMatchObject({
			completed_elsewhere: false
		});
		expect(clock.pending).toBe(0);
	});

	it('celebrates the whole loop, then announces it exactly once', async () => {
		const { store, clock, telemetry, server } = makeStore({
			firstCaptureCompleted: true,
			firstKBCompileCompleted: true
		});
		await store.load();
		await store.startStep('ask');

		server.state.firstQueryCompleted = true;
		await clock.advance(1_000);

		expect(store.celebrating).toBe(true);
		// Not yet: the celebration is part of the last step, and an event fired
		// on the latch makes the funnel's final stage look instant.
		expect(telemetry.names()).not.toContain('web_guided_start_completed');
		expect(store.visible).toBe(false);

		// The store keeps the celebration's clock rather than a card keeping it,
		// so the event does not hang on a page staying mounted for four seconds.
		await clock.advance(CELEBRATION_MS);

		expect(store.celebrating).toBe(false);
		expect(telemetry.names().filter((name) => name === 'web_guided_start_completed')).toHaveLength(
			1
		);
		// A further poll neither repeats it nor leaves anything ticking.
		await clock.advance(30_000);
		expect(telemetry.names().filter((name) => name === 'web_guided_start_completed')).toHaveLength(
			1
		);
		expect(clock.pending).toBe(0);
	});

	it('announces the completion even if the card went away mid-celebration', async () => {
		const { store, clock, telemetry, server } = makeStore({
			firstCaptureCompleted: true,
			firstKBCompileCompleted: true
		});
		await store.load();
		await store.startStep('ask');
		server.state.firstQueryCompleted = true;
		await clock.advance(1_000);

		// Home unmounting inside the four seconds used to leave `celebrating`
		// stuck true and the card replaying on every quick return. Now the
		// celebration belongs to the store, and a teardown that has something
		// left to finish does not stop it.
		expect(store.celebrating).toBe(true);
		await clock.advance(CELEBRATION_MS);

		expect(store.celebrating).toBe(false);
		expect(telemetry.names()).toContain('web_guided_start_completed');
	});

	it('refuses step 2 when there is nothing pending, and never opens a spotlight', async () => {
		const { store, clock, telemetry } = makeStore({
			firstCaptureCompleted: true,
			pendingFiles: 0
		});
		await store.load();

		await store.startStep('sync_learn');

		expect(store.activeStep).toBeNull();
		expect(store.blockedMessage).toBe(GUIDED_START_NOTHING_PENDING_LINE);
		expect(telemetry.names()).not.toContain('web_guided_start_step_started');
		// A refused step schedules no polling.
		expect(clock.pending).toBe(0);
	});

	it('starts step 2 anyway when the pending count cannot be read', async () => {
		const { store } = makeStore({ firstCaptureCompleted: true });
		await store.load();
		request.mockImplementation(async (path: string) => {
			if (path === '/v1/onboarding') return { firstCaptureCompleted: true };
			if (path === '/v1/memory-compile/pending') throw new Error('count unavailable');
			throw new Error(`unexpected path ${path}`);
		});

		await store.startStep('sync_learn');

		expect(store.activeStep?.id).toBe('sync_learn');
		expect(store.blockedMessage).toBeNull();
	});

	it('reports a skip and stops the poll', async () => {
		const { store, clock, telemetry } = makeStore();
		await store.load();
		await store.startStep('save_memory');

		await clock.advance(3_000);
		store.skip();

		expect(store.activeStep).toBeNull();
		expect(clock.pending).toBe(0);
		expect(telemetry.last('web_guided_start_step_skipped')?.props).toEqual({
			step: 'save_memory',
			elapsed_ms: 3_000
		});
	});

	it('hides on dismiss before the PATCH answers', async () => {
		const { store, telemetry } = makeStore();
		await store.load();

		const dismissing = store.dismiss();
		expect(store.visible).toBe(false);

		await dismissing;

		expect(store.visible).toBe(false);
		expect(store.saveFailed).toBeNull();
		expect(telemetry.names()).toContain('web_guided_start_dismissed');
	});

	it('un-hides and says so when the dismiss PATCH fails', async () => {
		const { store } = makeStore();
		await store.load();
		request.mockRejectedValue(new Error('patch refused'));

		await store.dismiss();

		expect(store.visible).toBe(true);
		expect(store.saveFailed).toBe('patch refused');
	});

	it('reopens from settings and clears the dismissal', async () => {
		const { store, telemetry } = makeStore({ guidedStartDismissedAt: '2026-09-01T00:00:00Z' });
		await store.load();
		expect(store.visible).toBe(false);

		await store.reopen();

		expect(store.visible).toBe(true);
		expect(telemetry.last('web_guided_start_reopened')?.props).toEqual({ source: 'settings' });
	});

	it('announces the card once per session, however often it renders', async () => {
		const { store, telemetry } = makeStore();
		await store.load();

		store.noteCardShown();
		store.noteCardShown();
		store.noteCardShown();

		expect(telemetry.names().filter((name) => name === 'web_guided_start_card_shown')).toHaveLength(
			1
		);
	});

	it('does not announce a card that is not visible', async () => {
		const { store, telemetry } = makeStore({
			firstCaptureCompleted: true,
			firstKBCompileCompleted: true,
			firstQueryCompleted: true
		});
		await store.load();

		store.noteCardShown();

		expect(telemetry.names()).not.toContain('web_guided_start_card_shown');
	});

	it('remembers a local action the immediate poll was too early to see', async () => {
		// The compile is asynchronous: pressing Sync & Learn does not latch
		// `firstKBCompileCompleted` by the time the immediate poll goes out. The
		// tab still saw the user act, so the completion that lands two polls
		// later is not somebody else's.
		const { store, clock, telemetry, server } = makeStore({ firstCaptureCompleted: true });
		await store.load();
		await store.startStep('sync_learn');

		await store.noteLocalAction();
		expect(store.activeStep?.id).toBe('sync_learn');

		server.state.firstKBCompileCompleted = true;
		await clock.advance(10_000);

		expect(store.activeStep).toBeNull();
		expect(telemetry.last('web_guided_start_step_completed')?.props).toMatchObject({
			step: 'sync_learn',
			completed_elsewhere: false
		});
	});

	it('shows a finished account the completed card for this session only', async () => {
		const { store } = makeStore({
			firstCaptureCompleted: true,
			firstKBCompileCompleted: true,
			firstQueryCompleted: true,
			guidedStartDismissedAt: '2026-09-01T00:00:00Z'
		});
		await store.load();
		expect(store.visible).toBe(false);

		await store.reopen();

		expect(store.visible).toBe(true);
		expect(store.progress.allDone).toBe(true);

		// Nothing persisted a way back into a finished wizard: a store built
		// fresh against the very same server is hidden again.
		const reloaded = createGuidedStartStore({ api });
		await reloaded.load();
		expect(reloaded.visible).toBe(false);
	});

	it('hides again when the reopened session dismisses the completed card', async () => {
		const { store } = makeStore({
			firstCaptureCompleted: true,
			firstKBCompileCompleted: true,
			firstQueryCompleted: true
		});
		await store.load();
		await store.reopen();
		expect(store.visible).toBe(true);

		await store.dismiss();

		expect(store.visible).toBe(false);
	});

	it('puts the dismissal back when the reopen PATCH fails', async () => {
		const { store } = makeStore({ guidedStartDismissedAt: '2026-09-01T00:00:00Z' });
		await store.load();
		expect(store.visible).toBe(false);
		request.mockRejectedValue(new Error('patch refused'));

		await store.reopen();

		// Consistent with `dismiss()`: an optimistic flip that did not save is
		// put back rather than left lying about the server's state.
		expect(store.visible).toBe(false);
		expect(store.saveFailed).toBe('patch refused');
	});

	it('keeps the card up when a background poll fails', async () => {
		const { store, clock } = makeStore();
		await store.load();
		await store.startStep('save_memory');
		request.mockRejectedValue(new Error('offline'));

		await clock.advance(3_000);

		// A missed poll is not a reason to abandon the step.
		expect(store.activeStep?.id).toBe('save_memory');
		expect(store.visible).toBe(true);
		expect(clock.pending).toBe(1);
	});
});

describe('the app-wide guided start instance', () => {
	const PERSONAL = 'vault-personal';
	const TEAM = 'vault-team';

	beforeEach(() => {
		request.mockReset();
		envMock.browser = true;
		resetGuidedStart();
	});

	it('can be peeked at without creating a store or fetching', async () => {
		expect(peekGuidedStartSnapshot(PERSONAL)).toBeNull();
		expect(request).not.toHaveBeenCalled();

		serve({ firstKBCompileCompleted: true }, fakeClock());
		const personal = guidedStart(api, PERSONAL);
		// A store that has not read the server yet knows nothing.
		expect(peekGuidedStartSnapshot(PERSONAL)).toBeNull();
		await personal.load();
		expect(peekGuidedStartSnapshot(PERSONAL)?.firstKBCompileCompleted).toBe(true);
		// Another vault's latches are not this one's.
		expect(peekGuidedStartSnapshot(TEAM)).toBeNull();
	});

	it('is one store per tab, so the open step survives navigation', () => {
		const first = guidedStart(api, PERSONAL);
		expect(guidedStart(api, PERSONAL)).toBe(first);
	});

	it('is forgotten on reset, so a second sign-in starts clean', () => {
		const first = guidedStart(api, PERSONAL);
		resetGuidedStart();
		expect(guidedStart(api, PERSONAL)).not.toBe(first);
	});

	it('never memoises on the server', () => {
		// One module instance is shared by every concurrent SSR request, so a
		// cached store would leak one user's open step into another's page.
		envMock.browser = false;
		expect(guidedStart(api, PERSONAL)).not.toBe(guidedStart(api, PERSONAL));
	});

	it('is a different store per vault, and stable within one', () => {
		const personal = guidedStart(api, PERSONAL);
		const team = guidedStart(api, TEAM);

		expect(team).not.toBe(personal);
		expect(guidedStart(api, TEAM)).toBe(team);
		// Switching back is a fresh store too. The old one was let go rather
		// than parked, so nothing about the first visit can come back.
		expect(guidedStart(api, PERSONAL)).not.toBe(personal);
	});

	it('leaves an open step behind with the vault it belonged to', async () => {
		const clock = fakeClock();
		serve({}, clock);

		const personal = guidedStart(api, PERSONAL);
		await personal.load();
		await personal.startStep('save_memory');
		expect(personal.activeStep?.id).toBe('save_memory');

		// `/v1/onboarding` is scoped by the `X-Vault-ID` header, so the next
		// read after a switch describes a different vault's onboarding row.
		// Feeding that to a reducer still holding this step would complete it —
		// a vault switch reported as progress the user never made, and, on a
		// vault that is already finished, a celebration nobody earned.
		const team = guidedStart(api, TEAM);

		expect(team).not.toBe(personal);
		expect(team.activeStep).toBeNull();
		expect(team.state.snapshot).toBeNull();
		expect(team.visible).toBe(false);
		expect(team.celebrating).toBe(false);
	});

	it('lets an unfinished celebration go with the vault it belonged to', async () => {
		// Documented behaviour, not an oversight. `guided_start_completed` rides
		// the end of the celebration, so a vault switch inside those four seconds
		// loses it for the vault being left — and that is the right trade: the
		// alternative is a capstone event reported against a vault the user has
		// already walked out of, which is the very confusion this keying exists
		// to stop.
		//
		// Global fake timers rather than this file's `fakeClock`, because the
		// app-wide instance builds its own store and therefore uses the real
		// `setTimeout`; the injectable clock only reaches `createGuidedStartStore`.
		vi.useFakeTimers();
		try {
			const server = serve(
				{ firstCaptureCompleted: true, firstKBCompileCompleted: true },
				{ now: () => 0 }
			);

			const personal = guidedStart(api, PERSONAL);
			await personal.load();
			await personal.startStep('ask');
			server.state.firstQueryCompleted = true;
			// A local action polls straight away, so the loop closes without the
			// clock moving at all. That leaves the celebration as the only thing
			// still ticking, which is exactly the window under test.
			await personal.noteLocalAction();
			expect(personal.celebrating).toBe(true);

			const team = guidedStart(api, TEAM);

			expect(team).not.toBe(personal);
			expect(team.celebrating).toBe(false);
			expect(team.state.snapshot).toBeNull();

			// Well past `CELEBRATION_MS`, and the store that was let go is still
			// frozen mid-celebration: `celebrated` never ran, so `completed` never
			// fired. Without the cancel in `stop()` that timer would go off here,
			// on a discarded store, and report the loop closing for a vault
			// nobody is looking at.
			await vi.advanceTimersByTimeAsync(CELEBRATION_MS * 3);
			expect(personal.celebrating).toBe(true);
		} finally {
			vi.useRealTimers();
		}
	});
});
