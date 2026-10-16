/**
 * The few numbers Home is allowed to carry.
 *
 * `/home` is capture. The dashboard is a separate page with charts, a period
 * picker and a ten-card view model, and pulling any of that back under the
 * composer would put a report where the box should be. So this reads three
 * cheap endpoints and nothing else: it must never import
 * `createHomeViewModel` or `#lib/dashboard/lazy-loader.js`, both of which drag
 * chart code into the `/home` route node and through its size budget
 * (`e2e/bundle-budget.e2e.ts`).
 *
 * Each endpoint keeps its own `CardState`, so a dead one shows an em dash in
 * its own tile instead of blanking the strip.
 */

import type { ApiClient } from '#lib/api/client.js';
import {
	failedState,
	loadedState,
	loadingState,
	type CardState
} from '#lib/dashboard/card-state.js';
import { friendlyLoadError } from '#lib/dashboard/format.js';
import type { components } from '#lib/types/generated/api.js';

type HomeSummaryResponse = components['schemas']['HomeSummaryResponse'];
type KBCompilePendingResponse = components['schemas']['KBCompilePendingResponse'];
type ResurfaceResponse = components['schemas']['ResurfaceResponse'];

/** The two numbers the strip takes from the home summary. */
export interface GlanceSummary {
	memoriesToday: number;
	streakDays: number;
}

/**
 * The single thing worth doing next, or nothing. Learning what is already
 * captured comes first: revisiting memories the vault has not read yet would
 * be reviewing an out-of-date picture.
 */
export type GlanceRecommendation =
	| { kind: 'sync'; count: number }
	| { kind: 'review'; count: number }
	| null;

export interface HomeGlanceOptions {
	/**
	 * Passed in rather than read from the session singleton, following
	 * `VaultFeed` — importing the store here would drag `$env` into every test
	 * that touches the strip.
	 */
	api: ApiClient;
}

export class HomeGlance {
	/** `GET /v1/dashboard/home` — feeds both the Today and Streak tiles. */
	summary = $state<CardState<GlanceSummary>>(loadingState());
	/** `GET /v1/memory-compile/pending` — no tile of its own; drives the action row. */
	pending = $state<CardState<number>>(loadingState());
	/**
	 * `GET /v1/me/resurface` — the To revisit tile. It used to count
	 * `memories` on `/v1/me/today`, which the server never sends, so the tile
	 * read 0 for everyone. The count is capped at the endpoint's limit of 10.
	 */
	revisit = $state<CardState<number>>(loadingState());
	/** True while a "Sync & Learn" compile is in flight. */
	syncing = $state(false);
	/**
	 * True when the last compile did not land. The row stays put and says so:
	 * a vanished row is what success looks like, so an outage that removed it
	 * would read as "done".
	 */
	syncFailed = $state(false);

	#api: ApiClient;

	constructor(options: HomeGlanceOptions) {
		this.#api = options.api;
	}

	/** Nothing to show: the strip renders no wrapper rather than three dashes. */
	get allTilesFailed(): boolean {
		return this.summary.status === 'failed' && this.revisit.status === 'failed';
	}

	/**
	 * Read from loaded states only. A count that failed to load is unknown, not
	 * zero, and the two mean opposite things here: coercing an unknown pending
	 * count to zero drops a real "Sync & Learn" and offers a review of a vault
	 * that may still have unlearned files in it. Unknown therefore recommends
	 * nothing, which is also what the strip shows while the counts are in
	 * flight.
	 */
	get recommendation(): GlanceRecommendation {
		if (this.pending.status !== 'loaded') return null;
		if (this.pending.value > 0) return { kind: 'sync', count: this.pending.value };
		if (this.revisit.status !== 'loaded') return null;
		if (this.revisit.value > 0) return { kind: 'review', count: this.revisit.value };
		return null;
	}

	/**
	 * `silent` skips the reset to skeletons, so the 30s revalidation replaces
	 * each number in place instead of blinking the strip back to em dashes.
	 */
	async load({ silent = false }: { silent?: boolean } = {}): Promise<void> {
		if (!silent) {
			this.summary = loadingState();
			this.pending = loadingState();
			this.revisit = loadingState();
		}
		await Promise.all([this.#loadSummary(), this.#loadPending(), this.#loadRevisit()]);
	}

	/**
	 * Compile everything the vault has not read yet, then re-ask for the count
	 * — the response says how much was ingested, not how much is left.
	 *
	 * A failure keeps the count it had, so the row stays on screen and the
	 * button carries the news. Replacing the count with a failed state would
	 * take the row away, and a row that went away is precisely what a compile
	 * that worked looks like.
	 */
	async syncAndLearn(): Promise<void> {
		if (this.syncing) return;
		this.syncing = true;
		this.syncFailed = false;
		try {
			await this.#api.request('/v1/memory-compile', { method: 'POST', body: {} });
			await this.#loadPending();
		} catch {
			this.syncFailed = true;
		} finally {
			this.syncing = false;
		}
	}

	async #loadSummary(): Promise<void> {
		try {
			const value = await this.#api.request<HomeSummaryResponse>('/v1/dashboard/home?period=today');
			this.summary = loadedState({
				memoriesToday: value.memoriesToday,
				streakDays: value.streakDays
			});
		} catch (error) {
			this.summary = failedState(friendlyLoadError(error));
		}
	}

	async #loadPending(): Promise<void> {
		try {
			const value = await this.#api.request<KBCompilePendingResponse>('/v1/memory-compile/pending');
			this.pending = loadedState(value.pendingFiles);
			// A count read straight from the server supersedes a stale
			// "Couldn't sync" — including on the 30s revalidation.
			this.syncFailed = false;
		} catch (error) {
			this.pending = failedState(friendlyLoadError(error));
		}
	}

	async #loadRevisit(): Promise<void> {
		try {
			const value = await this.#api.request<ResurfaceResponse>('/v1/me/resurface?limit=10');
			this.revisit = loadedState(value.items?.length ?? 0);
		} catch (error) {
			this.revisit = failedState(friendlyLoadError(error));
		}
	}
}

export function createHomeGlance(options: HomeGlanceOptions): HomeGlance {
	return new HomeGlance(options);
}
