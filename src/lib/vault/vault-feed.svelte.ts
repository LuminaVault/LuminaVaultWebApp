/**
 * A vault listing you can read from more than one page.
 *
 * The vault page grew its own copy of this logic when it was the only thing
 * listing files. The capture home needs the same listing with a different
 * filter, and a second copy would drift, so the listing half lives here and the
 * reader half stays on the page that reads.
 *
 * Two things this owns that a plain fetch does not:
 *
 *  - **Keyset paging.** The server pages on `created_at` via `before`, not an
 *    offset. A feed that grows while you are reading it would shift rows under
 *    an offset cursor and show you the same row twice.
 *  - **Optimistic rows.** A capture is in the vault before the listing knows
 *    about it, and on iOS it may be sitting in an offline queue and not be on
 *    the server at all yet. A row shown here is reconciled against the real one
 *    by path, which both clients can predict before the request is made.
 */

import { SvelteSet } from 'svelte/reactivity';
import type { ApiClient } from '$lib/api/client';
import { parityEndpoints } from '$lib/parity/endpoints';
import type { VaultFile, VaultListResponse } from '$lib/parity/types';

/** A row that is in the vault but not yet in a listing. */
export type OptimisticRow = VaultFile & {
	/** Shown instead of a size while the row is not yet real. */
	pendingLabel?: string;
};

export interface VaultFeedOptions {
	space?: string | null;
	q?: string | null;
	limit?: number;
	/**
	 * Passed in rather than read from the session singleton, following
	 * `downloadVaultExport`. Importing the store here would also drag `$env`
	 * into every test that touches the feed.
	 */
	api: ApiClient;
}

export class VaultFeed {
	/**
	 * The Space slug to scope to, or null for every Space. Mutable because the
	 * vault page drives it from `?space=` while home's is fixed — assign, then
	 * `load()`, which always restarts from the top of the listing.
	 */
	space = $state<string | null>(null);
	/** Substring match on path. Same contract as `space`. */
	query = $state<string | null>(null);

	#options: VaultFeedOptions;
	#server = $state<VaultFile[]>([]);
	#optimistic = $state<OptimisticRow[]>([]);
	#loading = $state(true);
	#loadingMore = $state(false);
	#error = $state<string | null>(null);
	#cursor = $state<string | null>(null);
	#exhausted = $state(false);

	/**
	 * Paths captured in this session that the listing has not caught up with
	 * yet. Only needed for the gap between the 202 and the first refetch — once
	 * a row is listed, `metadata.enrichmentStatus` is the authority.
	 */
	#justCaptured = new SvelteSet<string>();

	constructor(options: VaultFeedOptions) {
		this.#options = options;
		this.space = options.space ?? null;
		this.query = options.q ?? null;
	}

	/** Optimistic rows first, then the server's, newest first. */
	get files(): OptimisticRow[] {
		const known = new SvelteSet(this.#server.map((file) => file.path));
		const pending = this.#optimistic.filter((row) => !known.has(row.path));
		return [...pending, ...this.#server];
	}

	get loading(): boolean {
		return this.#loading;
	}

	get loadingMore(): boolean {
		return this.#loadingMore;
	}

	get error(): string | null {
		return this.#error;
	}

	get isEmpty(): boolean {
		return !this.#loading && this.files.length === 0;
	}

	get hasMore(): boolean {
		return !this.#exhausted && this.#cursor !== null;
	}

	/**
	 * `silent` skips the spinner. A background revalidation must not blank a
	 * feed someone is reading, so the old rows stay until the new ones arrive.
	 */
	async load({ silent = false }: { silent?: boolean } = {}): Promise<void> {
		if (!silent) this.#loading = true;
		this.#error = null;
		try {
			const page = await this.#fetch();
			this.#server = page.files ?? [];
			this.#cursor = page.nextBefore ?? null;
			this.#exhausted = !page.nextBefore;
			this.#forgetListed(this.#server);
		} catch (err) {
			// A failed silent reload keeps what is on screen: losing a feed you
			// were reading because a poll blipped is worse than stale rows.
			this.#error = err instanceof Error ? err.message : 'Could not load the vault.';
		} finally {
			this.#loading = false;
		}
	}

	async loadMore(): Promise<void> {
		if (this.#loadingMore || !this.hasMore) return;
		this.#loadingMore = true;
		try {
			const page = await this.#fetch(this.#cursor ?? undefined);
			const more = page.files ?? [];
			const known = new SvelteSet(this.#server.map((file) => file.path));
			this.#server = [...this.#server, ...more.filter((file) => !known.has(file.path))];
			this.#cursor = page.nextBefore ?? null;
			// A page that returns nothing new ends the feed even if the server
			// still hands back a cursor, so this cannot spin forever.
			this.#exhausted = !page.nextBefore || more.length === 0;
			this.#forgetListed(more);
		} catch (err) {
			this.#error = err instanceof Error ? err.message : 'Could not load more.';
		} finally {
			this.#loadingMore = false;
		}
	}

	/**
	 * Show a capture before the listing knows about it. Deduped by path, so the
	 * real row replaces this one rather than doubling it.
	 */
	prepend(row: OptimisticRow): void {
		this.#optimistic = [row, ...this.#optimistic.filter((existing) => existing.path !== row.path)];
	}

	/** Drop an optimistic row that will never arrive — a failed save. */
	discard(path: string): void {
		this.#optimistic = this.#optimistic.filter((row) => row.path !== path);
	}

	/**
	 * Note a link captured in this session, for the moment between the 202 and
	 * the first refetch when the file exists but is not yet in the listing.
	 */
	markEnriching(path: string): void {
		this.#justCaptured.add(path);
	}

	/**
	 * Whether the server is still fetching the page behind this link.
	 *
	 * `enrichmentStatus` is the server's own record — `pending` until the
	 * rewrite lands, then `done` or `failed`. This used to be a 60-second timer
	 * cleared on a size change, which was the only signal available before the
	 * field reached clients, and was wrong in both directions.
	 */
	isEnriching(file: VaultFile): boolean {
		const status = file.metadata?.enrichmentStatus;
		if (status) return status === 'pending';
		// Captured moments ago and not yet carrying metadata of its own.
		return this.#justCaptured.has(file.path);
	}

	async #fetch(before?: string): Promise<VaultListResponse> {
		return await this.#options.api.request<VaultListResponse>(
			parityEndpoints.vault.files({
				space: this.space ?? undefined,
				q: this.query?.trim() || undefined,
				limit: this.#options.limit ?? 30,
				before
			})
		);
	}

	/** Once a file is listed it carries its own status, so drop the stand-in. */
	#forgetListed(files: VaultFile[]): void {
		for (const file of files) {
			if (file.metadata?.enrichmentStatus) this.#justCaptured.delete(file.path);
		}
	}
}

export function createVaultFeed(options: VaultFeedOptions): VaultFeed {
	return new VaultFeed(options);
}
