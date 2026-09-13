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

import type { ApiClient } from '$lib/api/client';
import { parityEndpoints } from '$lib/parity/endpoints';
import type { VaultFile } from '$lib/parity/types';

/**
 * The list response as the server actually sends it.
 *
 * `VaultListResponse` in the generated types is `{files}` only, because the
 * openapi spec omits the two paging fields that `VaultController.list` returns
 * and `LuminaVaultShared` already declares. Delete this and use the generated
 * type once the spec is corrected.
 */
interface VaultListPage {
	files?: VaultFile[];
	limit?: number;
	nextBefore?: string | null;
}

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

/**
 * How long a link keeps its "Enriching…" badge before we stop claiming to
 * know. Enrichment is a detached task on the server with no status the client
 * can read, so this is a bounded guess, not a subscription.
 */
const ENRICHING_TTL_MS = 60_000;

export class VaultFeed {
	#options: VaultFeedOptions;
	#server = $state<VaultFile[]>([]);
	#optimistic = $state<OptimisticRow[]>([]);
	#loading = $state(true);
	#loadingMore = $state(false);
	#error = $state<string | null>(null);
	#cursor = $state<string | null>(null);
	#exhausted = $state(false);

	/**
	 * path -> what we knew when the row first appeared. Enrichment rewrites the
	 * file in place, so a size that differs from the one we first saw is the
	 * only signal available that the rewrite landed.
	 */
	#enriching = $state<Map<string, { since: number; size: number }>>(new Map());

	constructor(options: VaultFeedOptions) {
		this.#options = options;
	}

	/** Optimistic rows first, then the server's, newest first. */
	get files(): OptimisticRow[] {
		const known = new Set(this.#server.map((file) => file.path));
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
			this.#noteSizes(this.#server);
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
			const known = new Set(this.#server.map((file) => file.path));
			this.#server = [...this.#server, ...more.filter((file) => !known.has(file.path))];
			this.#cursor = page.nextBefore ?? null;
			// A page that returns nothing new ends the feed even if the server
			// still hands back a cursor, so this cannot spin forever.
			this.#exhausted = !page.nextBefore || more.length === 0;
			this.#noteSizes(more);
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
	 * Mark a just-captured link as still being fetched. The server answers 202
	 * with a placeholder note and rewrites it afterwards, and nothing in the
	 * list response says which state a file is in.
	 */
	markEnriching(path: string, now: number = Date.now()): void {
		const next = new Map(this.#enriching);
		next.set(path, { since: now, size: -1 });
		this.#enriching = next;
	}

	/** True while we still believe the file is a placeholder. */
	isEnriching(file: VaultFile, now: number = Date.now()): boolean {
		const seen = this.#enriching.get(file.path);
		if (!seen) return false;
		if (now - seen.since > ENRICHING_TTL_MS) return false;
		// Size recorded, and it has since changed: the rewrite landed.
		if (seen.size >= 0 && file.sizeBytes !== seen.size) return false;
		return true;
	}

	async #fetch(before?: string): Promise<VaultListPage> {
		return await this.#options.api.request<VaultListPage>(
			parityEndpoints.vault.files({
				space: this.#options.space ?? undefined,
				q: this.#options.q?.trim() || undefined,
				limit: this.#options.limit ?? 30,
				before
			})
		);
	}

	/** First sighting of a file fixes the size we compare later rewrites to. */
	#noteSizes(files: VaultFile[]): void {
		let changed = false;
		const next = new Map(this.#enriching);
		for (const file of files) {
			const seen = next.get(file.path);
			if (seen && seen.size < 0) {
				next.set(file.path, { since: seen.since, size: file.sizeBytes });
				changed = true;
			}
		}
		if (changed) this.#enriching = next;
	}
}

export function createVaultFeed(options: VaultFeedOptions): VaultFeed {
	return new VaultFeed(options);
}
