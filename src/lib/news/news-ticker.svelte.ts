/**
 * The breaking-news strip under the composer, for the first-party
 * `news-ticker` plugin.
 *
 * Reads one endpoint and keeps one `CardState`, so a dead aggregator shows
 * a quiet dash rather than an error under the box people came to type in.
 * A 404 means the plugin is not installed and the strip renders nothing;
 * a 409 means it is installed but switched off — same result. The last
 * good response is kept in localStorage so the strip paints instantly and
 * still shows something offline.
 */

import type { ApiClient } from '#lib/api/client.js';
import {
	failedState,
	loadedState,
	loadingState,
	type CardState
} from '#lib/dashboard/card-state.js';
import type { components } from '#lib/types/generated/api.js';

export type NewsTickerResponse = components['schemas']['NewsTickerResponse'];
export type NewsTickerItem = components['schemas']['NewsTickerItemDTO'];

const SNAPSHOT_KEY = 'lv-news-ticker-snapshot';
const REFRESH_MS = 5 * 60 * 1000;

export interface NewsTickerOptions {
	api: ApiClient;
	/** Injected so tests need no window. */
	storage?: Pick<Storage, 'getItem' | 'setItem'>;
	/** Epoch milliseconds. Injected so tests need no clock. */
	now?: () => number;
}

/** Status codes that mean "no strip", not "something broke". */
function isAbsent(error: unknown): boolean {
	const status = (error as { status?: number } | null)?.status;
	return status === 404 || status === 409;
}

export function readSnapshot(
	storage: Pick<Storage, 'getItem'> | undefined
): NewsTickerResponse | undefined {
	try {
		const raw = storage?.getItem(SNAPSHOT_KEY);
		if (!raw) return undefined;
		const parsed = JSON.parse(raw) as NewsTickerResponse;
		return Array.isArray(parsed?.items) ? parsed : undefined;
	} catch {
		return undefined;
	}
}

export function writeSnapshot(
	storage: Pick<Storage, 'setItem'> | undefined,
	data: NewsTickerResponse
): void {
	try {
		storage?.setItem(SNAPSHOT_KEY, JSON.stringify(data));
	} catch {
		// Quota or private mode: no offline fallback, nothing else changes.
	}
}

/**
 * Coarse relative time: a ticker says "2h", not a timestamp.
 *
 * Both sides are epoch milliseconds rather than `Date`: nothing here needs a
 * date object, and `svelte/prefer-svelte-reactivity` rightly objects to a
 * mutable built-in Date in a module this reactive.
 */
export function timeAgo(iso: string, nowMs: number): string {
	const at = Date.parse(iso);
	if (Number.isNaN(at)) return '';
	const min = Math.floor((nowMs - at) / 60_000);
	if (min < 1) return 'now';
	if (min < 60) return `${min}m`;
	const h = Math.floor(min / 60);
	if (h < 24) return `${h}h`;
	return `${Math.floor(h / 24)}d`;
}

export class NewsTicker {
	/** `GET /v1/news/ticker`. `installed` is false on 404/409. */
	ticker = $state<CardState<NewsTickerResponse>>(loadingState());
	installed = $state(true);
	/** True when the strip is showing a stored snapshot rather than a fresh read. */
	fromSnapshot = $state(false);

	#api: ApiClient;
	#storage: Pick<Storage, 'getItem' | 'setItem'> | undefined;
	#now: () => number;
	#timer: ReturnType<typeof setInterval> | undefined;

	constructor(options: NewsTickerOptions) {
		this.#api = options.api;
		this.#storage = options.storage;
		this.#now = options.now ?? Date.now;
		const snapshot = readSnapshot(this.#storage);
		if (snapshot) {
			this.ticker = loadedState(snapshot);
			this.fromSnapshot = true;
		}
	}

	get items(): NewsTickerItem[] {
		return this.ticker.status === 'loaded' ? this.ticker.value.items : [];
	}

	get stale(): boolean {
		return this.fromSnapshot || (this.ticker.status === 'loaded' && this.ticker.value.stale);
	}

	/** Nothing to show: not installed, off, or empty with no snapshot. */
	get hidden(): boolean {
		return !this.installed || (this.ticker.status !== 'loading' && this.items.length === 0);
	}

	relative(item: NewsTickerItem): string {
		return timeAgo(item.publishedAt, this.#now());
	}

	async load({ silent = false }: { silent?: boolean } = {}): Promise<void> {
		if (!silent && this.ticker.status !== 'loaded') this.ticker = loadingState();
		try {
			const data = await this.#api.request<NewsTickerResponse>('/v1/news/ticker?limit=20');
			this.installed = true;
			this.fromSnapshot = false;
			this.ticker = loadedState(data);
			writeSnapshot(this.#storage, data);
		} catch (error) {
			if (isAbsent(error)) {
				this.installed = false;
				return;
			}
			// Keep what is on screen; a stored snapshot beats a blank strip.
			if (this.ticker.status !== 'loaded')
				this.ticker = failedState('Headlines are unavailable right now.');
			this.fromSnapshot = this.ticker.status === 'loaded';
		}
	}

	/** Refreshes every five minutes while the tab is visible, and on focus. */
	start(): () => void {
		const tick = () => {
			if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
			void this.load({ silent: true });
		};
		this.#timer = setInterval(tick, REFRESH_MS);
		const onVisible = () => {
			if (document.visibilityState === 'visible') void this.load({ silent: true });
		};
		if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
		return () => {
			if (this.#timer) clearInterval(this.#timer);
			if (typeof document !== 'undefined')
				document.removeEventListener('visibilitychange', onVisible);
		};
	}
}

export function createNewsTicker(options: NewsTickerOptions): NewsTicker {
	return new NewsTicker(options);
}
