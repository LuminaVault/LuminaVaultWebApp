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
import type { ApiClient } from '#lib/api/client.js';
import { isAPIError } from '#lib/api/errors.js';
import { serverReason } from '#lib/api/structured-error.js';
import { friendlyLoadError } from '#lib/dashboard/format.js';
import { parityEndpoints } from '#lib/parity/endpoints.js';
import type { VaultFile, VaultListResponse } from '#lib/parity/types.js';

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

/** `rows`, then those of `more` that are not among them. */
function withoutRepeats(rows: VaultFile[], more: VaultFile[]): VaultFile[] {
	const known = new Set(rows.map((file) => file.path));
	return [...rows, ...more.filter((file) => !known.has(file.path))];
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
	/** How many pages are on screen. */
	#pages = 1;
	/** Goes up with every listing the user asks for. */
	#generation = 0;
	/** The read that started last. These never reject. */
	#last: Promise<void> = Promise.resolve();

	/**
	 * Paths captured in this session that the listing has not caught up with
	 * yet. Only needed for the gap between the 202 and the first refetch — once
	 * a row is listed, `metadata.enrichmentStatus` is the authority.
	 */
	#justCaptured = new SvelteSet<string>();

	/**
	 * Rows removed on screen whose DELETE has not been sent yet. Keyed by path
	 * so `files` can filter them out even when a background poll lists them
	 * again — the server still has the file until the window closes.
	 */
	#pendingRemoval = new SvelteMap<string, PendingRemoval>();

	/** The last `update` of each path that a read under way may still undo. */
	#updates = new SvelteMap<string, (row: VaultFile) => VaultFile>();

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
	 * feed someone is reading, so the old rows stay until the new ones arrive,
	 * and as many pages are read again as were on screen.
	 *
	 * `newest` is for timers: it reads the first page only and keeps the older
	 * rows as they are, so a long list does not cost a request per page each time.
	 */
	load({
		silent = false,
		newest = false
	}: { silent?: boolean; newest?: boolean } = {}): Promise<void> {
		if (silent) {
			return this.#inTurn((generation) =>
				newest && this.#pages > 1
					? this.#refreshNewest(generation)
					: this.#reload(generation, this.#pages)
			);
		}
		// The user asked for a listing, perhaps with another filter: do not wait for
		// the reads under way, and drop what they bring.
		this.#loading = true;
		this.#loadingMore = false;
		const run = this.#reload(++this.#generation, 1, true);
		this.#last = run;
		return run;
	}

	async #reload(generation: number, pages: number, asked = false): Promise<void> {
		this.#error = null;
		try {
			let page = await this.#fetch();
			let rows = page.files ?? [];
			let read = 1;
			while (read < pages && page.nextBefore && page.files?.length) {
				if (generation !== this.#generation) return;
				page = await this.#fetch(page.nextBefore);
				rows = withoutRepeats(rows, page.files ?? []);
				read++;
			}
			if (generation !== this.#generation) return;
			this.#server = rows;
			this.#pages = read;
			this.#cursor = page.nextBefore ?? null;
			this.#exhausted = !page.nextBefore || !page.files?.length;
			this.#forgetListed(rows);
		} catch (err) {
			if (generation !== this.#generation) return;
			this.#error = friendlyLoadError(err, 'Could not load the vault.');
			// A failed silent reload keeps what is on screen: losing a feed you
			// were reading because a poll blipped is worse than stale rows. A listing
			// the user asked for may have another filter, and the old rows are not it.
			if (asked) {
				this.#server = [];
				this.#pages = 1;
				this.#cursor = null;
			}
		} finally {
			if (generation === this.#generation) this.#loading = false;
		}
	}

	async #refreshNewest(generation: number): Promise<void> {
		this.#error = null;
		try {
			const page = await this.#fetch();
			if (generation !== this.#generation) return;
			const rows = page.files ?? [];
			// A page has every file down to its cursor, so what is older is on the
			// pages after it.
			const from = page.nextBefore ? Date.parse(page.nextBefore) : NaN;
			const times = this.#server.map((file) => Date.parse(file.createdAt ?? ''));
			const older = this.#server.filter((_, i) => times[i] < from);
			// Without a file on both sides of the cursor, the old rows do not follow
			// on from this page: read them all again.
			if (older.length === 0 || !times.some((time) => time >= from)) {
				await this.#reload(generation, this.#pages);
				return;
			}
			this.#server = withoutRepeats(rows, older);
			this.#forgetListed(rows);
		} catch (err) {
			if (generation !== this.#generation) return;
			this.#error = friendlyLoadError(err, 'Could not load the vault.');
		}
	}

	async loadMore(): Promise<void> {
		if (this.#loadingMore || !this.hasMore) return;
		const generation = this.#generation;
		this.#loadingMore = true;
		await this.#inTurn((current) => this.#append(current));
		// A new listing has its own flag.
		if (generation === this.#generation) this.#loadingMore = false;
	}

	async #append(generation: number): Promise<void> {
		// The read before this one may have reached the end.
		if (!this.hasMore) return;
		this.#error = null;
		try {
			const page = await this.#fetch(this.#cursor ?? undefined);
			if (generation !== this.#generation) return;
			const more = page.files ?? [];
			this.#server = withoutRepeats(this.#server, more);
			this.#pages++;
			this.#cursor = page.nextBefore ?? null;
			// A page that returns nothing new ends the feed even if the server
			// still hands back a cursor, so this cannot spin forever.
			this.#exhausted = !page.nextBefore || more.length === 0;
			this.#forgetListed(more);
		} catch (err) {
			if (generation !== this.#generation) return;
			this.#error = friendlyLoadError(err, 'Could not load more.');
		}
	}

	/**
	 * Runs `read` after the reads already under way. A background reload and
	 * "Show more" both replace the cursor, and side by side one of them would
	 * leave a gap in the list. `read` belongs to the listing on screen now: it
	 * does not start, or drops its result, when a new one has started since.
	 */
	#inTurn(read: (generation: number) => Promise<void>): Promise<void> {
		const generation = this.#generation;
		const run = this.#last.then(() =>
			generation === this.#generation ? read(generation) : undefined
		);
		this.#last = run;
		return run;
	}

	/**
	 * Show a capture before the listing knows about it. Deduped by path, so the
	 * real row replaces this one rather than doubling it.
	 */
	prepend(row: OptimisticRow): void {
		this.#optimistic = [row, ...this.#optimistic.filter((existing) => existing.path !== row.path)];
	}

	/**
	 * Change the row at `path`, if it is listed, after this client wrote the file.
	 * Done at once, and again after the reads already under way: one that started
	 * before the write brings the old row back.
	 */
	update(path: string, change: (row: VaultFile) => VaultFile): void {
		const apply = () => {
			const at = (row: OptimisticRow): OptimisticRow =>
				row.path === path ? { ...change(row), path } : row;
			this.#server = this.#server.map(at);
			this.#optimistic = this.#optimistic.map(at);
		};
		apply();
		this.#updates.set(path, change);
		void this.#inTurn(() => {
			// A later change of the same row has its own turn.
			if (this.#updates.get(path) === change) {
				this.#updates.delete(path);
				apply();
			}
			return Promise.resolve();
		});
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
			// Nothing to carry across the rename: enrichment state is the
			// server's `metadata.enrichmentStatus`, and `moved` is the server's
			// own row, so it already reports the right status at the new path.
			return true;
		} catch (err) {
			// The Go server's reason (`{"error":{"message"}}`, no `code`) says
			// what to change: a name it refuses, or one already taken.
			this.#error =
				(isAPIError(err) && err.kind === 'httpError' ? serverReason(err.data) : null) ??
				friendlyLoadError(err, 'Could not rename that.');
			return false;
		}
	}

	#fetch(before?: string): Promise<VaultListResponse> {
		return this.#options.api.request<VaultListResponse>(
			parityEndpoints.vault.files({
				space: this.space ?? undefined,
				q: this.query?.trim() || undefined,
				limit: this.#options.limit ?? 30,
				before
			}),
			// Backlog E8.4: `properties` keys are the note's own; keep them as written.
			{ responseKeys: 'asIs' }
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
