/**
 * Keeps a page current without a reload.
 *
 * The web app reads the same server the iOS app writes to, so anything captured
 * on the phone is already on the server — the browser just has no reason to ask
 * again until you navigate. This refetches when the tab comes back to the front
 * and on a slow interval while it is visible, which is what makes a capture made
 * on the phone show up on a tab you left open.
 *
 * Deliberately not a subscription: there is no change feed on the server, and a
 * 30s poll on a visible tab is cheaper to run and reason about than per-tenant
 * SSE fanout. A hidden tab polls nothing at all.
 */

export interface DocumentLike {
	visibilityState: DocumentVisibilityState;
	addEventListener(type: string, handler: EventListenerOrEventListenerObject): void;
	removeEventListener(type: string, handler: EventListenerOrEventListenerObject): void;
}

export interface WindowLike {
	addEventListener(type: string, handler: EventListenerOrEventListenerObject): void;
	removeEventListener(type: string, handler: EventListenerOrEventListenerObject): void;
}

export interface RevalidationOptions {
	/** Poll cadence while the tab is visible. `0` disables the interval. */
	intervalMs?: number;
	/**
	 * Refreshes closer together than this are dropped. Returning to a tab fires
	 * `visibilitychange` and `focus` back to back; without this the server would
	 * see two identical requests every time.
	 */
	minGapMs?: number;
	doc?: DocumentLike;
	win?: WindowLike;
}

export interface RevalidationHandle {
	/** Remove every listener and stop the timer. Safe to call more than once. */
	stop(): void;
	/** Refresh now, subject to the same in-flight guard. */
	refreshNow(): Promise<void>;
}

const NOOP_HANDLE: RevalidationHandle = {
	stop: () => {},
	refreshNow: async () => {}
};

/**
 * Starts revalidating. Call once per page and `stop()` on destroy:
 *
 * ```ts
 * $effect(() => startRevalidation(() => loadFiles({ silent: true })).stop);
 * ```
 *
 * `refresh` is expected to swallow its own errors and show them in the page; a
 * rejection here is logged and otherwise ignored so one failed poll never ends
 * the schedule.
 */
export function startRevalidation(
	refresh: () => void | Promise<void>,
	options: RevalidationOptions = {}
): RevalidationHandle {
	const doc = options.doc ?? (typeof document === 'undefined' ? undefined : document);
	const win = options.win ?? (typeof window === 'undefined' ? undefined : window);
	// SSR, or a prerender pass: nothing to listen to and no tab to refresh.
	if (!doc || !win) return NOOP_HANDLE;

	const intervalMs = options.intervalMs ?? 30_000;
	const minGapMs = options.minGapMs ?? 1_000;

	let timer: ReturnType<typeof setInterval> | null = null;
	let inFlight = false;
	let lastRunAt = Number.NEGATIVE_INFINITY;
	let stopped = false;

	async function run(): Promise<void> {
		if (stopped || inFlight) return;
		const now = Date.now();
		if (now - lastRunAt < minGapMs) return;
		inFlight = true;
		lastRunAt = now;
		try {
			await refresh();
		} catch (error) {
			// A failed poll is not a failed page — the next one may well work.
			console.warn('[revalidate] refresh failed', error);
		} finally {
			inFlight = false;
		}
	}

	function startTimer(): void {
		if (timer !== null || intervalMs <= 0) return;
		timer = setInterval(() => void run(), intervalMs);
	}

	function stopTimer(): void {
		if (timer === null) return;
		clearInterval(timer);
		timer = null;
	}

	function onVisibilityChange(): void {
		if (doc!.visibilityState === 'visible') {
			void run();
			startTimer();
		} else {
			stopTimer();
		}
	}

	function onFocus(): void {
		void run();
	}

	doc.addEventListener('visibilitychange', onVisibilityChange);
	win.addEventListener('focus', onFocus);
	if (doc.visibilityState === 'visible') startTimer();

	return {
		stop(): void {
			stopped = true;
			stopTimer();
			doc.removeEventListener('visibilitychange', onVisibilityChange);
			win.removeEventListener('focus', onFocus);
		},
		refreshNow: run
	};
}
