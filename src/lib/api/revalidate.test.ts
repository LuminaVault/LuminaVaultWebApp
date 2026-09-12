import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startRevalidation, type DocumentLike, type WindowLike } from './revalidate';

/** Minimal stand-ins so this runs in the node project — no jsdom, no browser. */
function fakeEnvironment(initial: 'visible' | 'hidden' = 'visible') {
	const listeners = new Map<string, Set<() => void>>();

	const add = (type: string, handler: EventListenerOrEventListenerObject) => {
		const set = listeners.get(type) ?? new Set();
		set.add(handler as () => void);
		listeners.set(type, set);
	};
	const remove = (type: string, handler: EventListenerOrEventListenerObject) => {
		listeners.get(type)?.delete(handler as () => void);
	};

	const doc: DocumentLike = {
		visibilityState: initial,
		addEventListener: add,
		removeEventListener: remove
	};
	const win: WindowLike = { addEventListener: add, removeEventListener: remove };

	return {
		doc,
		win,
		listenerCount: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
		emit(type: string) {
			for (const handler of listeners.get(type) ?? []) handler();
		},
		setVisibility(state: 'visible' | 'hidden') {
			doc.visibilityState = state;
			this.emit('visibilitychange');
		}
	};
}

describe('startRevalidation', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('does not refresh on start — the page has just loaded its own data', () => {
		const env = fakeEnvironment();
		const refresh = vi.fn();

		const handle = startRevalidation(refresh, { doc: env.doc, win: env.win });

		expect(refresh).not.toHaveBeenCalled();
		handle.stop();
	});

	it('refreshes on the interval while the tab is visible', async () => {
		const env = fakeEnvironment();
		const refresh = vi.fn();

		const handle = startRevalidation(refresh, {
			intervalMs: 30_000,
			doc: env.doc,
			win: env.win
		});

		await vi.advanceTimersByTimeAsync(30_000);
		expect(refresh).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(30_000);
		expect(refresh).toHaveBeenCalledTimes(2);

		handle.stop();
	});

	it('never polls while the tab is hidden', async () => {
		const env = fakeEnvironment();
		const refresh = vi.fn();

		const handle = startRevalidation(refresh, {
			intervalMs: 30_000,
			doc: env.doc,
			win: env.win
		});

		env.setVisibility('hidden');
		await vi.advanceTimersByTimeAsync(5 * 30_000);

		expect(refresh).not.toHaveBeenCalled();
		handle.stop();
	});

	it('refreshes once when the tab becomes visible again, then resumes polling', async () => {
		const env = fakeEnvironment();
		const refresh = vi.fn();

		const handle = startRevalidation(refresh, {
			intervalMs: 30_000,
			doc: env.doc,
			win: env.win
		});

		env.setVisibility('hidden');
		await vi.advanceTimersByTimeAsync(60_000);
		env.setVisibility('visible');

		expect(refresh).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(30_000);
		expect(refresh).toHaveBeenCalledTimes(2);

		handle.stop();
	});

	it('collapses the focus and visibility events a tab switch fires together', async () => {
		const env = fakeEnvironment();
		const refresh = vi.fn();

		const handle = startRevalidation(refresh, {
			intervalMs: 30_000,
			doc: env.doc,
			win: env.win
		});

		env.setVisibility('hidden');
		env.setVisibility('visible');
		env.emit('focus');

		expect(refresh).toHaveBeenCalledTimes(1);
		handle.stop();
	});

	it('does not stack refreshes when one is still in flight', async () => {
		const env = fakeEnvironment();
		let resolveRefresh: () => void = () => {};
		const refresh = vi.fn(
			() =>
				new Promise<void>((resolve) => {
					resolveRefresh = resolve;
				})
		);

		const handle = startRevalidation(refresh, {
			intervalMs: 30_000,
			minGapMs: 0,
			doc: env.doc,
			win: env.win
		});

		await vi.advanceTimersByTimeAsync(30_000);
		expect(refresh).toHaveBeenCalledTimes(1);

		env.emit('focus');
		expect(refresh).toHaveBeenCalledTimes(1);

		resolveRefresh();
		await vi.advanceTimersByTimeAsync(0);

		env.emit('focus');
		expect(refresh).toHaveBeenCalledTimes(2);

		handle.stop();
	});

	it('keeps polling after a refresh throws', async () => {
		const env = fakeEnvironment();
		const refresh = vi.fn().mockRejectedValue(new Error('offline'));

		const handle = startRevalidation(refresh, {
			intervalMs: 30_000,
			doc: env.doc,
			win: env.win
		});

		await vi.advanceTimersByTimeAsync(30_000);
		await vi.advanceTimersByTimeAsync(30_000);

		expect(refresh).toHaveBeenCalledTimes(2);
		handle.stop();
	});

	it('removes every listener and stops the timer on stop', async () => {
		const env = fakeEnvironment();
		const refresh = vi.fn();

		const handle = startRevalidation(refresh, {
			intervalMs: 30_000,
			doc: env.doc,
			win: env.win
		});
		expect(env.listenerCount()).toBeGreaterThan(0);

		handle.stop();

		expect(env.listenerCount()).toBe(0);
		await vi.advanceTimersByTimeAsync(5 * 30_000);
		expect(refresh).not.toHaveBeenCalled();
	});

	it('is inert without a document, so SSR can call it unguarded', async () => {
		const refresh = vi.fn();

		const handle = startRevalidation(refresh, { doc: undefined, win: undefined });
		await vi.advanceTimersByTimeAsync(5 * 30_000);

		expect(refresh).not.toHaveBeenCalled();
		handle.stop();
	});
});
