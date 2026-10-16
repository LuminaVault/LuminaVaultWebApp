/**
 * The guided-start store: the one place that owns which step is open.
 *
 * It is module-level and not per-component on purpose. Step 3 sends the user
 * to `/chat`, which unmounts Home; a store that lived in the card would take
 * the open step down with it and the spotlight would never survive the
 * navigation it exists to cause.
 *
 * Everything with a decision in it lives in `guided-start-reducer.ts`. This
 * file is the impure half: it fetches, it keeps a clock, it turns reducer
 * effects into telemetry. The clock is injected (`now` / `schedule` / `cancel`)
 * so the doc's 5-minute cap is a test that finishes in milliseconds instead of
 * one nobody will ever run.
 *
 * Polling is the whole design, not a fallback. Completion is the server's
 * word: a client never writes `firstCaptureCompleted`, and "saved" in a tab is
 * not "saved" on the server — iOS drains offline captures long after the fact.
 * A local signal (`noteLocalAction`) only makes the next poll happen sooner.
 */

import { browser } from '$app/env';
import type { ApiClient } from '#lib/api/client.js';
import type { components } from '#lib/types/generated/api.js';
import type { TelemetryEvent, TelemetryProperties } from '#lib/telemetry/posthog.js';
import {
	emptyGuidedStartState,
	isStepComplete,
	progressOf,
	reduce,
	visibility,
	type GuidedStartEffect,
	type GuidedStartEvent,
	type GuidedStartProgress,
	type GuidedStartSnapshot,
	type GuidedStartSource,
	type GuidedStartState,
	type GuidedStartVisibility
} from './guided-start-reducer';
import { guidedStartStep, type GuidedStartStep, type GuidedStepId } from './guided-start-steps';
import {
	createOnboardingState,
	guidedStartDismissedAt,
	guidedStartSnapshot,
	type OnboardingState
} from './onboarding-state.svelte';

type KBCompilePendingResponse = components['schemas']['KBCompilePendingResponse'];

/** docs/guided-start.md: 1s, 2s, 4s, 8s, then every 10s… */
export const POLL_DELAYS_MS = [1_000, 2_000, 4_000, 8_000] as const;
/** …that "every 10s"… */
export const POLL_STEADY_MS = 10_000;
/** …and the point at which the step gives up and closes quietly. */
export const POLL_TIMEOUT_MS = 300_000;

/**
 * How long the completed card celebrates before it retires itself.
 *
 * The clock lives here rather than in the card because `guided_start_completed`
 * hangs off the end of the celebration (docs/guided-start.md), and an event
 * that depends on a page staying mounted for four seconds is an event that
 * quietly stops firing for anyone who navigates. It also uses the injected
 * clock, so the whole thing stays testable in milliseconds.
 *
 * ## The four seconds are a known, accepted hole. Please leave them
 *
 * Because the event waits for this timer, anything that ends the tab inside
 * the window loses it outright: a close, a crash, a mobile browser evicting a
 * backgrounded page, or — deliberately — a vault switch, which lets the store
 * go rather than report a capstone event against a vault the user has left.
 * Before the event moved here it fired atomically with the latch and none of
 * that could happen.
 *
 * That is the trade the contract asks for, in as many words: "`completed`
 * fires once, after the final celebration finishes, not at the moment the last
 * latch flips — the celebration is part of the step, and firing early makes
 * the funnel's last stage look instant." A funnel whose last stage is always
 * instant is a funnel that cannot tell you anything about the last stage; a
 * funnel that drops a few percent of its final events to closed tabs still
 * can. So this is not a bug to fix back.
 *
 * Two repairs that look obvious and are worse. Firing on the latch as well
 * double-counts and puts the old, useless timing back. Racing a `beacon` or a
 * `fetch` from `pagehide`/`visibilitychange` fires the event for celebrations
 * the user never actually saw — which is the same lie, arriving by a more
 * expensive route, with an unload handler on every authenticated page to
 * maintain. If this ever needs to be tighter, shorten the window; do not move
 * the event.
 */
export const CELEBRATION_MS = 4_000;

/** Delay before the `attempt`-th poll of an open step, counting from zero. */
export function pollDelayForAttempt(attempt: number): number {
	return POLL_DELAYS_MS[attempt] ?? POLL_STEADY_MS;
}

/** The slice of `#lib/telemetry/posthog.js` this store uses, so tests can fake it. */
export interface GuidedStartTelemetry {
	capture(event: TelemetryEvent, properties?: TelemetryProperties): void;
}

export interface GuidedStartStoreOptions {
	api: ApiClient;
	/** Defaults to a fresh one over the same `api`. */
	onboarding?: OnboardingState;
	telemetry?: GuidedStartTelemetry;
	now?: () => number;
	schedule?: (fn: () => void, ms: number) => unknown;
	cancel?: (handle: unknown) => void;
}

/**
 * The real sink, loaded lazily. A static import would pull
 * dynamic `$app/env/public` into every test that touches this store, which is the
 * same reason `HomeGlance` takes its `ApiClient` by injection.
 */
const lazyTelemetry: GuidedStartTelemetry = {
	capture(event, properties) {
		void import('#lib/telemetry/posthog.js')
			.then((module) => module.telemetry.capture(event, properties))
			.catch(() => {
				// Analytics never surfaces as an app error.
			});
	}
};

export class GuidedStartStore {
	#state = $state<GuidedStartState>(emptyGuidedStartState());
	/**
	 * A dismissal or a reopen that failed to save. The optimistic flip has
	 * already been put back by the time this is set; it only supplies the
	 * words.
	 */
	saveFailed = $state<string | null>(null);

	readonly onboarding: OnboardingState;

	#api: ApiClient;
	#telemetry: GuidedStartTelemetry;
	#now: () => number;
	#schedule: (fn: () => void, ms: number) => unknown;
	#cancel: (handle: unknown) => void;

	#timer: unknown = null;
	#celebration: unknown = null;
	#attempt = 0;
	#cardShown = false;
	/**
	 * Settings › "Show me around" on an account that already finished the loop.
	 * The contract wants the completed card back for this session and wants no
	 * way to persist re-entry into a finished wizard, so this lives on the
	 * instance and dies with the tab — it is never read from or written to the
	 * server.
	 */
	#revealFinished = false;

	constructor(options: GuidedStartStoreOptions) {
		this.#api = options.api;
		this.onboarding = options.onboarding ?? createOnboardingState({ api: options.api });
		this.#telemetry = options.telemetry ?? lazyTelemetry;
		this.#now = options.now ?? (() => Date.now());
		this.#schedule =
			options.schedule ??
			((fn, ms) => setTimeout(fn, ms) as unknown as ReturnType<typeof setTimeout>);
		this.#cancel =
			options.cancel ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
	}

	get state(): GuidedStartState {
		return this.#state;
	}

	get visibility(): GuidedStartVisibility {
		return visibility(this.#state.snapshot, this.#state.dismissed);
	}

	/** `loaded && !allDone && !dismissed`. Also the predicate Home hides the news ticker on. */
	get visible(): boolean {
		const state = this.visibility;
		if (state.visible) return true;
		// The one exception the contract carves out: a finished account that
		// asked to be shown around again sees the completed card until reload.
		// A later dismiss still hides it, and nothing outlives the tab.
		return this.#revealFinished && state.loaded && !state.dismissed;
	}

	get progress(): GuidedStartProgress {
		return progressOf(this.#state.snapshot);
	}

	get activeStep(): GuidedStartStep | null {
		const active = this.#state.active;
		return active ? guidedStartStep(active.stepId) : null;
	}

	/** Step 2's refusal, when it refused. */
	get blockedMessage(): string | null {
		return this.#state.blocked?.message ?? null;
	}

	get celebrating(): boolean {
		return this.#state.celebrating;
	}

	/** First read. Safe to call on every Home mount; it is one cheap GET. */
	async load(): Promise<void> {
		await this.refresh();
	}

	/**
	 * Re-reads `/v1/onboarding` and feeds it to the reducer. A failure is
	 * swallowed: a poll that missed must not close an open step or take the
	 * card off screen.
	 */
	async refresh({ localActionSeen }: { localActionSeen?: boolean } = {}): Promise<void> {
		await this.onboarding.load({ silent: this.#state.snapshot !== null });
		const snapshot = this.onboarding.snapshot;
		if (!snapshot) return;
		this.#dispatch({
			type: 'snapshot',
			snapshot: guidedStartSnapshot(snapshot),
			dismissed: guidedStartDismissedAt(snapshot) !== null,
			at: this.#now(),
			// Deliberately passed through as `undefined` rather than defaulted to
			// `false`: the reducer falls back to what the open step already knows
			// (`event.localActionSeen ?? active.localActionSeen`), and `false ?? x`
			// is `false`. Defaulting here would mean a user who acted, whose
			// immediate poll was too early to see the latch, gets reported as
			// `completed_elsewhere` on the poll that finally catches it.
			localActionSeen
		});
	}

	/**
	 * Opens a step — after a refresh, because spotlighting something the user
	 * has already done is worse than not offering the step at all.
	 */
	async startStep(stepId: GuidedStepId, source: GuidedStartSource = 'auto'): Promise<void> {
		await this.onboarding.load({ silent: this.#state.snapshot !== null });
		const loaded = this.onboarding.snapshot;
		if (!loaded) return;
		const snapshot = guidedStartSnapshot(loaded);

		// Only step 2 has a precondition, and only step 2 pays for the extra GET.
		const target = isStepComplete(snapshot, stepId) ? progressOf(snapshot).nextIncomplete : stepId;
		const pending = target === 'sync_learn' ? await this.#pendingCount() : null;

		this.#dispatch({ type: 'start', stepId, snapshot, source, at: this.#now(), pending });
	}

	/** The Skip button, and Escape. */
	skip(): void {
		this.#dispatch({ type: 'skip', at: this.#now() });
	}

	/**
	 * The `×`. Hides straight away and saves afterwards; a save that fails puts
	 * the card back rather than leaving the user with a card they dismissed
	 * that returns on the next device.
	 */
	async dismiss(): Promise<void> {
		const snapshot = this.#state.snapshot;
		if (!snapshot) return;
		this.saveFailed = null;
		this.#dispatch({ type: 'snapshot', snapshot, dismissed: true, at: this.#now() });
		this.#telemetry.capture('web_guided_start_dismissed');
		try {
			await this.onboarding.dismissGuidedStart();
		} catch (error) {
			this.saveFailed = errorMessage(error);
			this.#dispatch({ type: 'snapshot', snapshot, dismissed: false, at: this.#now() });
		}
	}

	/**
	 * Settings › "Show me around". Clears the dismissal, and brings the card
	 * back for this session even when all three latches are already true —
	 * without persisting anything that would let a finished wizard re-open on
	 * the next load.
	 */
	async reopen(source: GuidedStartSource = 'settings'): Promise<void> {
		this.saveFailed = null;
		const snapshot = this.#state.snapshot;
		const wasDismissed = this.#state.dismissed;
		const wasRevealed = this.#revealFinished;
		if (snapshot) {
			this.#dispatch({ type: 'snapshot', snapshot, dismissed: false, at: this.#now() });
		}
		this.#revealFinished = true;
		this.#telemetry.capture('web_guided_start_reopened', { source });
		try {
			await this.onboarding.reopenGuidedStart();
			await this.refresh();
		} catch (error) {
			// Same discipline as `dismiss()`: an optimistic flip that did not
			// save goes back, rather than leaving the UI asserting something
			// about the server that is not true.
			this.saveFailed = errorMessage(error);
			this.#revealFinished = wasRevealed;
			if (snapshot && wasDismissed) {
				this.#dispatch({ type: 'snapshot', snapshot, dismissed: true, at: this.#now() });
			}
		}
	}

	/**
	 * "The user just did the thing in this tab." It brings the next poll
	 * forward and keeps the completion off `completed_elsewhere`; it never
	 * completes the step on its own.
	 */
	async noteLocalAction(): Promise<void> {
		if (!this.#state.active) return;
		this.#clearTimer();
		await this.refresh({ localActionSeen: true });
		this.#armPoll();
	}

	/** `guided_start_card_shown` is once per app session, not once per render. */
	noteCardShown(): void {
		if (this.#cardShown || !this.visible) return;
		this.#cardShown = true;
		this.#telemetry.capture('web_guided_start_card_shown');
	}

	/**
	 * The celebration finished. Normally the store's own clock calls this; it
	 * stays public because a real confetti animation should be able to end it
	 * early, and because it is the seam the reducer tests drive.
	 */
	markCelebrated(): void {
		this.#dispatch({ type: 'celebrated' });
	}

	/**
	 * Drops any pending timer — for a host component's teardown.
	 *
	 * That includes the celebration, which is why a host must not call this
	 * while `celebrating` is true: stopping there would strand
	 * `guided_start_completed`. Home checks both.
	 */
	stop(): void {
		this.#clearTimer();
		this.#clearCelebration();
	}

	#dispatch(event: GuidedStartEvent): void {
		const wasActive = this.#state.active;
		const wasCelebrating = this.#state.celebrating;
		const { state, effects } = reduce(this.#state, event);
		this.#state = state;
		for (const effect of effects) this.#report(effect);

		const active = state.active;
		// Compared by step rather than by object identity: recording a local
		// action replaces the `active` object without opening a new step, and
		// that must not rewind the backoff.
		const opened =
			active && (active.stepId !== wasActive?.stepId || active.startedAt !== wasActive?.startedAt);
		if (opened) {
			// A newly opened step restarts the schedule from 1s.
			this.#attempt = 0;
			this.#armPoll();
		} else if (!active && wasActive) {
			this.#clearTimer();
		}

		if (state.celebrating && !wasCelebrating) this.#armCelebration();
	}

	#armCelebration(): void {
		this.#clearCelebration();
		this.#celebration = this.#schedule(() => {
			this.#celebration = null;
			this.#dispatch({ type: 'celebrated' });
		}, CELEBRATION_MS);
	}

	#clearCelebration(): void {
		if (this.#celebration === null) return;
		this.#cancel(this.#celebration);
		this.#celebration = null;
	}

	#report(effect: GuidedStartEffect): void {
		switch (effect.kind) {
			case 'step_started':
				this.#telemetry.capture('web_guided_start_step_started', {
					step: effect.step,
					source: effect.source
				});
				break;
			case 'step_completed':
				this.#telemetry.capture('web_guided_start_step_completed', {
					step: effect.step,
					elapsed_ms: effect.elapsedMs,
					completed_elsewhere: effect.completedElsewhere
				});
				break;
			case 'step_skipped':
				this.#telemetry.capture('web_guided_start_step_skipped', {
					step: effect.step,
					elapsed_ms: effect.elapsedMs
				});
				break;
			case 'step_timed_out':
				this.#telemetry.capture('web_guided_start_step_timed_out', {
					step: effect.step,
					elapsed_ms: effect.elapsedMs
				});
				break;
			case 'completed':
				this.#telemetry.capture('web_guided_start_completed');
				break;
		}
	}

	#armPoll(): void {
		this.#clearTimer();
		const active = this.#state.active;
		if (!active) return;

		const elapsed = this.#now() - active.startedAt;
		const delay = pollDelayForAttempt(this.#attempt);
		const remaining = POLL_TIMEOUT_MS - elapsed;

		// The cap wins over the next tick: a step that would poll past five
		// minutes closes at five minutes instead.
		if (delay >= remaining) {
			this.#timer = this.#schedule(
				() => {
					this.#timer = null;
					this.#dispatch({ type: 'timeout', at: this.#now() });
				},
				Math.max(0, remaining)
			);
			return;
		}

		this.#attempt += 1;
		this.#timer = this.#schedule(() => {
			this.#timer = null;
			void this.#poll();
		}, delay);
	}

	async #poll(): Promise<void> {
		await this.refresh();
		this.#armPoll();
	}

	async #pendingCount(): Promise<number | null> {
		try {
			const value = await this.#api.request<KBCompilePendingResponse>('/v1/memory-compile/pending');
			return value.pendingFiles ?? null;
		} catch {
			// Unknown is not zero. A dead count endpoint must not withhold the
			// step; the worst case is a compile that latches nothing and the
			// step times out quietly.
			return null;
		}
	}

	#clearTimer(): void {
		if (this.#timer === null) return;
		this.#cancel(this.#timer);
		this.#timer = null;
	}
}

function errorMessage(error: unknown): string {
	return error instanceof Error && error.message ? error.message : "Couldn't save.";
}

export function createGuidedStartStore(options: GuidedStartStoreOptions): GuidedStartStore {
	return new GuidedStartStore(options);
}

let shared: GuidedStartStore | null = null;
let sharedVaultId: string | null = null;

/**
 * The app-wide instance for one vault, built lazily against the session's
 * `ApiClient`.
 *
 * Lazy because the session singleton reads `$env`, and importing this module
 * must stay free for anything that only wants the reducer or the step copy.
 *
 * ## Why the vault is part of the key
 *
 * `GET/PATCH /v1/onboarding` is scoped by the `X-Vault-ID` header: each vault
 * has its own three latches and its own dismissal. This store, though, is
 * module-level precisely so an open step can outlive the page — it is mounted
 * above the `{#key session.activeVaultId}` boundary that remounts every other
 * Home view model, so a vault switch does not reach it the way it reaches them.
 *
 * Keyed on nothing, that combination is a bug with teeth: switch vaults with a
 * step open and the next poll feeds the *new* vault's latches to a reducer
 * still holding the *old* vault's step. On a vault that already did the loop
 * that reads as a step completing (`completed_elsewhere: true`), or as the
 * whole loop closing, complete with a celebration — progress reported for a
 * menu selection. Keyed on the vault, the switch drops the step with the vault
 * it belonged to, which is the only reading of it that is true.
 *
 * Never memoised on the server. The `(app)` group is not `ssr = false`, so one
 * module instance is shared by every concurrent SSR request — a cached store
 * there would put one user's open step, dismissal and celebration into another
 * user's page.
 *
 * ## Every caller must read the vault from the same place
 *
 * This is the one rule, and it is not enforceable by the types, so: **pass
 * `session.activeVaultId` and nothing else.**
 *
 * `vaultId` is doing two jobs at once. It is the cache key, and — because
 * callers read it inside a `$derived` — it is also the dependency that makes a
 * switch propagate to them at all. Those two jobs are why releasing the old
 * store happens here, in what is otherwise a lookup: key and trigger move
 * together, so no reader can be left holding a store that was stopped
 * underneath it.
 *
 * It is idempotent per id, so repeated reads with the same vault are free and
 * the effect is invisible while everyone agrees. Two live callers passing
 * *different* ids would each release the other's store on every read, and the
 * thrash would present as a card that never finishes loading. Today that
 * cannot happen — both call sites derive from `session.activeVaultId` — and a
 * third one must do the same.
 *
 * The two ways out of the side effect are both worse. Pushing the reset from
 * `session.setActiveVault()` (which already imports `resetGuidedStart`) would
 * drop the store without giving any component a reason to re-read, leaving
 * them on a stopped one. Importing the session here would put `$env` into
 * every test that touches onboarding, which is the same reason the `ApiClient`
 * is injected rather than reached for.
 */
export function guidedStart(api: ApiClient, vaultId: string | null): GuidedStartStore {
	if (!browser) return createGuidedStartStore({ api });
	if (shared && sharedVaultId !== vaultId) resetGuidedStart();
	sharedVaultId = vaultId;
	shared ??= createGuidedStartStore({ api });
	return shared;
}

/**
 * The latches the app-wide store last read for `vaultId`, without creating a
 * store or fetching anything — `null` when there is no store for that vault
 * or its first `GET /v1/onboarding` has not landed. Read-only: callers use it
 * to *follow* a latch (capture decides `processed` on it), never to set one.
 */
export function peekGuidedStartSnapshot(vaultId: string | null): GuidedStartSnapshot | null {
	if (!shared || sharedVaultId !== vaultId) return null;
	return shared.state.snapshot;
}

/**
 * Forget the app-wide instance. Called from `clearLocalSession()`, because a
 * second user signing in on the same tab would otherwise inherit the first
 * one's `dismissed`, open step and celebration, and have their
 * `card_shown` swallowed by the previous session's once-per-session memo. Also
 * called by `guidedStart()` itself when the active vault changes.
 */
export function resetGuidedStart(): void {
	shared?.stop();
	shared = null;
	sharedVaultId = null;
}

export type { GuidedStartSnapshot, GuidedStartSource, GuidedStartState };
