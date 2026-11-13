import { isAPIError } from '#lib/api/errors.js';
import { friendlyLoadError } from '#lib/dashboard/format.js';
import { session } from '#lib/stores/session.svelte.js';
import { graphQuery, type BrainGraph, type BrainVault, type GraphRequest } from './brain-api';

export type GraphLoad =
	| { status: 'loading' }
	| { status: 'loaded'; graph: BrainGraph }
	| { status: 'missing-focus' } // 404 with a focus set
	/** `code` is the HTTP status when there was one. */
	| { status: 'failed'; message: string; code: number | null };

/** The free tier allows about 10 graph requests a minute; refetches wait this long. */
const DEBOUNCE_MS = 400;

function isRateLimited(error: unknown): boolean {
	if (!isAPIError(error)) return false;
	return error.kind === 'rateLimited' || (error.kind === 'httpError' && error.statusCode === 429);
}

function isNotFound(error: unknown): boolean {
	return isAPIError(error) && error.kind === 'httpError' && error.statusCode === 404;
}

function httpStatus(error: unknown): number | null {
	return isAPIError(error) && error.kind === 'httpError' ? error.statusCode : null;
}

/** Two requests are the same when they would ask the server the same thing. */
function same(a: GraphRequest | null, b: GraphRequest): boolean {
	return a !== null && graphQuery(a) === graphQuery(b);
}

/** Sorted by name then id, so chips and vault colours do not depend on what loaded first. */
function sortVaults(vaults: BrainVault[]): BrainVault[] {
	return [...vaults].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

/**
 * Loads the one graph across all of the user's vaults for the /brain route,
 * and decides when to ask: `sync` is handed the request the URL describes on
 * every change and fetches only when it differs from the graph on screen.
 */
export class BrainGraphViewModel {
	state = $state<GraphLoad>({ status: 'loading' });
	/** True while a refetch runs with a graph already on screen. */
	refreshing = $state(false);
	/** Set on a 429, cleared by the next request that completes without one. */
	rateLimited = $state(false);
	/**
	 * A refetch over a shown graph failed with something other than a 429 or a
	 * focus 404. The graph stays; this holds the friendly message until the
	 * next success.
	 */
	refreshError = $state<string | null>(null);
	/** The last request sent (or handed back to `sync` as what is on screen). */
	request = $state<GraphRequest>({ vaults: null, focus: null, depth: 1, similar: false });
	/** The request behind the graph on screen; null until one loads. */
	loaded = $state<GraphRequest | null>(null);
	/** True while a scheduled load waits out its debounce. */
	private pending = $state(false);
	/** Every vault of the first unfiltered response; until then, every vault seen. */
	private vaults = $state.raw<BrainVault[]>([]);
	private sawAllVaults = false;

	private started = false;
	/** The newest request asked for; what `retry` loads. */
	private wanted: GraphRequest = this.request;
	private seq = 0;
	private timer: ReturnType<typeof setTimeout> | null = null;
	private controller: AbortController | null = null;

	/**
	 * A graph is on screen but the request asked for since was refused or
	 * failed, so the URL and the controls describe something else.
	 */
	get stale(): boolean {
		return (
			!this.refreshing &&
			!this.pending &&
			this.state.status === 'loaded' &&
			!same(this.loaded, this.request)
		);
	}

	get knownVaults(): BrainVault[] {
		return this.vaults;
	}

	/**
	 * The page's one entry point. The first call loads at once; later ones
	 * wait out the debounce. Back to the graph on screen (a chip off and on
	 * inside the debounce, Similar given up after a failure) asks nothing and
	 * drops whatever was on its way. Back to the request in flight asks nothing
	 * either. A missing focus or a failure is not a graph on screen, so after
	 * either any request fetches.
	 */
	sync(req: GraphRequest): void {
		this.wanted = req;
		if (!this.started) {
			this.started = true;
			void this.load(req);
			return;
		}
		if (this.state.status === 'loaded' && same(this.loaded, req)) {
			this.cancelTimer();
			if (this.refreshing) this.abandon();
			this.refreshing = false;
			this.request = req;
			return;
		}
		// Back to the request already on its way: it lands on its own, so asking
		// again would only spend a request; whatever was scheduled since is dropped.
		if (this.controller !== null && same(this.request, req)) {
			this.cancelTimer();
			return;
		}
		this.schedule(req);
	}

	/** Loads the newest request now. */
	retry(): Promise<void> {
		return this.load(this.wanted);
	}

	/** Fetches now. A response that lands after a newer request started is dropped. */
	async load(req: GraphRequest): Promise<void> {
		this.cancelTimer();
		this.started = true;
		this.wanted = req;
		this.request = req;
		const mine = this.abandon();
		const controller = new AbortController();
		this.controller = controller;
		if (this.state.status === 'loaded') {
			this.refreshing = true;
		} else {
			this.state = { status: 'loading' };
		}
		try {
			const graph = await session.api.request<BrainGraph>(graphQuery(req), {
				signal: controller.signal
			});
			if (mine !== this.seq) return;
			this.state = { status: 'loaded', graph };
			this.loaded = req;
			this.rateLimited = false;
			this.refreshError = null;
			this.refreshing = false;
			this.learnVaults(graph.vaults, !req.vaults || req.vaults.length === 0);
		} catch (error) {
			if (mine !== this.seq) return;
			this.refreshing = false;
			this.rateLimited = isRateLimited(error);
			if (this.rateLimited) {
				// Keep whatever is on screen; only an empty screen turns into an error.
				if (this.state.status === 'loaded') return;
			} else if (isNotFound(error) && req.focus) {
				this.state = { status: 'missing-focus' };
				return;
			} else if (this.state.status === 'loaded') {
				this.refreshError = friendlyLoadError(error);
				return;
			}
			this.state = { status: 'failed', message: friendlyLoadError(error), code: httpStatus(error) };
		} finally {
			if (mine === this.seq) this.controller = null;
		}
	}

	/** Debounced load: calls inside the window coalesce into one with the last arguments. */
	schedule(req: GraphRequest): void {
		this.cancelTimer();
		this.wanted = req;
		this.pending = true;
		this.timer = setTimeout(() => {
			this.timer = null;
			this.pending = false;
			void this.load(req);
		}, DEBOUNCE_MS);
	}

	/** Drops a scheduled load that has not started; one already in flight still lands. */
	cancel(): void {
		this.cancelTimer();
	}

	/** Nothing in flight or scheduled writes anything afterwards. */
	dispose(): void {
		this.cancelTimer();
		this.abandon();
	}

	private learnVaults(vaults: BrainVault[], unfiltered: boolean): void {
		if (this.sawAllVaults) return;
		if (unfiltered) {
			this.sawAllVaults = true;
			this.vaults = sortVaults(vaults);
			return;
		}
		const fresh = vaults.filter((v) => !this.vaults.some((k) => k.id === v.id));
		if (fresh.length > 0) this.vaults = sortVaults([...this.vaults, ...fresh]);
	}

	/** Drops the request in flight, if any; returns the new sequence number. */
	private abandon(): number {
		this.controller?.abort();
		this.controller = null;
		return ++this.seq;
	}

	private cancelTimer(): void {
		if (this.timer !== null) {
			clearTimeout(this.timer);
			this.timer = null;
		}
		this.pending = false;
	}
}
