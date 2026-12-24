/**
 * How many captures Home still has to learn, and the compile that learns them.
 *
 * `/home` is capture. The dashboard is a separate page with charts, a period
 * picker and a ten-card view model, and pulling any of that back under the
 * composer would put a report where the box should be. So this reads one cheap
 * endpoint and nothing else: it must never import `createHomeViewModel` or
 * `#lib/dashboard/lazy-loader.js`, both of which drag chart code into the
 * `/home` route node and through its size budget (`e2e/bundle-budget.e2e.ts`).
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

type KBCompilePendingResponse = components['schemas']['KBCompilePendingResponse'];

export interface HomeGlanceOptions {
	/**
	 * Passed in rather than read from the session singleton, following
	 * `VaultFeed` — importing the store here would drag `$env` into every test
	 * that touches the strip.
	 */
	api: ApiClient;
}

export class HomeGlance {
	/** `GET /v1/memory-compile/pending` — drives the Sync & Learn row. */
	pending = $state<CardState<number>>(loadingState());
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

	/**
	 * Zero until a count has loaded. A count that failed to load is unknown, not
	 * zero, but both mean the same thing on Home: there is no number to show and
	 * nothing certain to offer.
	 */
	get unlearned(): number {
		return this.pending.status === 'loaded' ? this.pending.value : 0;
	}

	/**
	 * `silent` skips the reset to loading, so the 30s revalidation replaces the
	 * number in place instead of blinking the row away.
	 */
	async load({ silent = false }: { silent?: boolean } = {}): Promise<void> {
		if (!silent) this.pending = loadingState();
		await this.#loadPending();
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
}

export function createHomeGlance(options: HomeGlanceOptions): HomeGlance {
	return new HomeGlance(options);
}
