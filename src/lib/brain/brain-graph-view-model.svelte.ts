import { isAPIError } from '#lib/api/errors.js';
import { friendlyLoadError } from '#lib/dashboard/format.js';
import { session } from '#lib/stores/session.svelte.js';
import { graphQuery, type BrainGraph, type GraphRequest } from './brain-api';

export type GraphLoad =
	| { status: 'loading' }
	| { status: 'loaded'; graph: BrainGraph }
	| { status: 'missing-focus' } // 404 with a focus set
	| { status: 'failed'; message: string };

/** The free tier allows about 10 graph requests a minute; refetches wait this long. */
const DEBOUNCE_MS = 400;

function isRateLimited(error: unknown): boolean {
	if (!isAPIError(error)) return false;
	return error.kind === 'rateLimited' || (error.kind === 'httpError' && error.statusCode === 429);
}

function isNotFound(error: unknown): boolean {
	return isAPIError(error) && error.kind === 'httpError' && error.statusCode === 404;
}

/** Loads the one graph across all of the user's vaults for the /brain route. */
export class BrainGraphViewModel {
	state = $state<GraphLoad>({ status: 'loading' });
	/** True while a refetch runs with a graph already on screen. */
	refreshing = $state(false);
	/** Set on a 429, cleared on the next success. */
	rateLimited = $state(false);
	/**
	 * A refetch over a shown graph failed with something other than a 429 or a
	 * focus 404. The graph stays; this holds the friendly message until the
	 * next success.
	 */
	refreshError = $state<string | null>(null);
	/** The last request asked for. */
	request = $state<GraphRequest>({ vaults: null, focus: null, depth: 1, similar: false });
	/** The request behind the graph on screen; null until one loads. */
	loaded = $state<GraphRequest | null>(null);

	private seq = 0;
	private timer: ReturnType<typeof setTimeout> | null = null;

	/** Fetches now. A response that lands after a newer request started is dropped. */
	async load(req: GraphRequest): Promise<void> {
		this.cancelTimer();
		this.request = req;
		const mine = ++this.seq;
		if (this.state.status === 'loaded') {
			this.refreshing = true;
		} else {
			this.state = { status: 'loading' };
		}
		try {
			const graph = await session.api.request<BrainGraph>(graphQuery(req));
			if (mine !== this.seq) return;
			this.state = { status: 'loaded', graph };
			this.loaded = req;
			this.rateLimited = false;
			this.refreshError = null;
			this.refreshing = false;
		} catch (error) {
			if (mine !== this.seq) return;
			this.refreshing = false;
			if (isRateLimited(error)) {
				this.rateLimited = true;
				// Keep whatever is on screen; only an empty screen turns into an error.
				if (this.state.status === 'loaded') return;
			} else if (isNotFound(error) && req.focus) {
				this.state = { status: 'missing-focus' };
				return;
			} else if (this.state.status === 'loaded') {
				this.refreshError = friendlyLoadError(error);
				return;
			}
			this.state = { status: 'failed', message: friendlyLoadError(error) };
		}
	}

	/** Debounced load: calls inside the window coalesce into one with the last arguments. */
	schedule(req: GraphRequest): void {
		this.cancelTimer();
		this.request = req;
		this.timer = setTimeout(() => {
			this.timer = null;
			void this.load(req);
		}, DEBOUNCE_MS);
	}

	/** Drops a scheduled load that has not started; one already in flight still lands. */
	cancel(): void {
		this.cancelTimer();
	}

	dispose(): void {
		this.cancelTimer();
	}

	private cancelTimer(): void {
		if (this.timer !== null) {
			clearTimeout(this.timer);
			this.timer = null;
		}
	}
}
