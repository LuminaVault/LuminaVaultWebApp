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

import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import type { ApiClient } from '$lib/api/client';
import { friendlyLoadError } from '$lib/dashboard/format';
import { parityEndpoints } from '$lib/parity/endpoints';
import type { VaultFile, VaultListResponse } from '$lib/parity/types';

/** A row taken off screen whose DELETE has not been sent yet. */
interface PendingRemoval {
	row: VaultFile;
	timer: ReturnType<typeof setTimeout>;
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
	 * path -> what we knew when the row first appeared. Enrichment rewrites the
	 * file in place, so a size that differs from the one we first saw is the
	 * only signal available that the rewrite landed.
	 */
	#enriching = new SvelteMap<string, { since: number; size: number }>();

	/**
	 * Rows removed on screen whose DELETE has not been sent yet. Keyed by path
	 * so `files` can filter them out even when a background poll lists them
	 * again — the server still has the file until the window closes.
	 */
	#pendingRemoval = new SvelteMap<string, PendingRemoval>();

	constructor(options: VaultFeedOptions) {
		this.#options = options;
		this.space = options.space ?? null;
		this.query = options.q ?? null;
	}

	/** Optimistic rows first, then the server's, newest first. */
	get files(): OptimisticRow[] {
		const known = new SvelteSet(this.#server.map((file) => file.path));
		const pending = this.#optimistic.filter((row) => !known.has(row.path));
		const rows = [...pending, ...this.#server];
		if (this.#pendingRemoval.size === 0) return rows;
		return rows.filter((row) => !this.#pendingRemoval.has(row.path));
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
			this.#error = friendlyLoadError(err, 'Could not load the vault.');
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
			this.#noteSizes(more);
		} catch (err) {
			this.#error = friendlyLoadError(err, 'Could not load more.');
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
		this.#enriching.set(path, { since: now, size: -1 });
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

	/**
	 * Take the row off screen now and delete it after `delayMs`.
	 *
	 * The window is the undo. There is no server undelete: `DELETE
	 * /v1/vault/files/**` also drops the memories derived from the file
	 * (`VaultController.delete` → `deleteBySourceVaultFileID`), and nothing can
	 * put those back. So the only honest "Undo" is one that runs before the
	 * request is sent.
	 */
	remove(path: string, { delayMs = 6_000 }: { delayMs?: number } = {}): void {
		if (this.#pendingRemoval.has(path)) return;
		const row = this.files.find((file) => file.path === path);
		if (!row) return;
		const timer = setTimeout(() => void this.#commitRemoval(path), delayMs);
		this.#pendingRemoval.set(path, { row, timer });
	}

	/** Cancel a pending delete. True if it was still in the window. */
	undoRemove(path: string): boolean {
		const pending = this.#pendingRemoval.get(path);
		if (!pending) return false;
		clearTimeout(pending.timer);
		this.#pendingRemoval.delete(path);
		return true;
	}

	/**
	 * Send every pending delete now. A page that is unmounting calls this so a
	 * row you deleted does not quietly come back because its timer died with
	 * the component.
	 */
	async flushRemovals(): Promise<void> {
		const paths = [...this.#pendingRemoval.keys()];
		await Promise.all(paths.map((path) => this.#commitRemoval(path)));
	}

	async #commitRemoval(path: string): Promise<void> {
		const pending = this.#pendingRemoval.get(path);
		if (!pending) return;
		clearTimeout(pending.timer);
		try {
			await this.#options.api.request(parityEndpoints.vault.file(path), { method: 'DELETE' });
			// Drop it from both lists so the next poll does not resurrect it
			// between the response landing and the listing refreshing.
			this.#server = this.#server.filter((file) => file.path !== path);
			this.#optimistic = this.#optimistic.filter((row) => row.path !== path);
			this.#pendingRemoval.delete(path);
		} catch (err) {
			// Put it back: a row that vanished and was never deleted is worse
			// than one that is still there with an error above it.
			this.#pendingRemoval.delete(path);
			this.#error = friendlyLoadError(err, 'Could not delete that.');
		}
	}

	/**
	 * Rename or relocate within the tenant root. The server rejects an
	 * overwrite with 409 rather than clobbering, so a clash surfaces as an
	 * error and the original row stays put.
	 *
	 * This moves the path only. A file's Space is fixed at upload — the server's
	 * `move` never touches `spaceID`.
	 */
	async rename(path: string, newPath: string): Promise<boolean> {
		if (path === newPath || newPath.trim().length === 0) return false;
		try {
			const moved = await this.#options.api.request<VaultFile>(parityEndpoints.vault.move(), {
				method: 'POST',
				body: { path, newPath }
			});
			this.#server = this.#server.map((file) => (file.path === path ? moved : file));
			this.#optimistic = this.#optimistic.filter((row) => row.path !== path);
			const wasEnriching = this.#enriching.get(path);
			if (wasEnriching) {
				this.#enriching.delete(path);
				this.#enriching.set(moved.path, wasEnriching);
			}
			return true;
		} catch (err) {
			this.#error = friendlyLoadError(err, 'Could not rename that.');
			return false;
		}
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

	/** First sighting of a file fixes the size we compare later rewrites to. */
	#noteSizes(files: VaultFile[]): void {
		for (const file of files) {
			const seen = this.#enriching.get(file.path);
			if (seen && seen.size < 0) {
				this.#enriching.set(file.path, { since: seen.since, size: file.sizeBytes });
			}
		}
	}
}

export function createVaultFeed(options: VaultFeedOptions): VaultFeed {
	return new VaultFeed(options);
}
