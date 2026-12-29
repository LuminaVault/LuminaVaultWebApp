/**
 * The vault feed's paging and reconciliation.
 *
 * This carries the `.svelte.test.ts` suffix because the module uses runes —
 * `vite.config.ts`'s `client` project is the one that compiles them.
 *
 * The cases below are the ones where getting it wrong is invisible in a happy
 * path demo and obvious to a user: a cursor that repeats rows, an optimistic
 * row that doubles when the real one lands, and a background poll that blanks
 * the feed you were reading because the network blipped.
 */

import { describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '#lib/api/client.js';
import { APIError } from '#lib/api/errors.js';
import type { VaultFile } from '#lib/parity/types.js';
import { createVaultFeed } from './vault-feed.svelte';

function file(path: string, sizeBytes = 120): VaultFile {
	return {
		id: path,
		path,
		contentType: 'text/markdown',
		sizeBytes,
		createdAt: '2026-09-12T14:30:05Z'
	};
}

/** An ApiClient stand-in that only needs to answer `request`. */
function apiReturning(...pages: unknown[]) {
	const request = vi.fn();
	for (const page of pages) request.mockResolvedValueOnce(page);
	return { api: { request } as unknown as ApiClient, request };
}

describe('load', () => {
	it('asks for the configured page size and keeps what comes back', async () => {
		const { api, request } = apiReturning({ files: [file('inbox/a.md')], nextBefore: null });
		const feed = createVaultFeed({ limit: 30, api });

		await feed.load();

		expect(request).toHaveBeenCalledWith('/v1/vault/files?limit=30', { responseKeys: 'asIs' });
		expect(feed.files.map((f) => f.path)).toEqual(['inbox/a.md']);
		expect(feed.loading).toBe(false);
		expect(feed.hasMore).toBe(false);
	});

	it('reports an empty vault as empty rather than as loading forever', async () => {
		const { api } = apiReturning({ files: [] });
		const feed = createVaultFeed({ api });

		await feed.load();

		expect(feed.isEmpty).toBe(true);
	});

	it('keeps the rows on screen when a silent reload fails', async () => {
		const { api, request } = apiReturning({ files: [file('inbox/a.md')], nextBefore: null });
		const feed = createVaultFeed({ api });
		await feed.load();

		request.mockRejectedValueOnce(new Error('offline'));
		await feed.load({ silent: true });

		// The error is surfaced, but not by throwing away what you were reading.
		expect(feed.error).toBe('offline');
		expect(feed.files.map((f) => f.path)).toEqual(['inbox/a.md']);
	});
});

describe('loadMore', () => {
	it('pages on the keyset cursor, not an offset', async () => {
		const { api, request } = apiReturning(
			{ files: [file('inbox/a.md')], nextBefore: '2026-09-12T14:00:00Z' },
			{ files: [file('inbox/b.md')], nextBefore: null }
		);
		const feed = createVaultFeed({ limit: 30, api });

		await feed.load();
		expect(feed.hasMore).toBe(true);
		await feed.loadMore();

		expect(request).toHaveBeenLastCalledWith(
			'/v1/vault/files?limit=30&before=2026-09-12T14%3A00%3A00Z',
			{ responseKeys: 'asIs' }
		);
		expect(feed.files.map((f) => f.path)).toEqual(['inbox/a.md', 'inbox/b.md']);
		expect(feed.hasMore).toBe(false);
	});

	it('never shows the same file twice when pages overlap', async () => {
		// Keyset paging on a feed that is being written to can hand back a row
		// already on screen; that must not become a duplicate row.
		const { api } = apiReturning(
			{ files: [file('inbox/a.md')], nextBefore: '2026-09-12T14:00:00Z' },
			{ files: [file('inbox/a.md'), file('inbox/b.md')], nextBefore: null }
		);
		const feed = createVaultFeed({ api });

		await feed.load();
		await feed.loadMore();

		expect(feed.files.map((f) => f.path)).toEqual(['inbox/a.md', 'inbox/b.md']);
	});

	it('stops when a page adds nothing, even if the server still offers a cursor', async () => {
		const { api, request } = apiReturning(
			{ files: [file('inbox/a.md')], nextBefore: '2026-09-12T14:00:00Z' },
			{ files: [], nextBefore: '2026-09-12T13:00:00Z' }
		);
		const feed = createVaultFeed({ api });

		await feed.load();
		await feed.loadMore();

		expect(feed.hasMore).toBe(false);
		await feed.loadMore();
		expect(request).toHaveBeenCalledTimes(2);
	});

	it('keeps the pages on screen, and drops a deleted file, on a silent reload', async () => {
		const first = { files: [file('a.md')], nextBefore: '2026-09-12T14:00:00Z' };
		const { api, request } = apiReturning(
			first,
			{ files: [file('b.md'), file('c.md')], nextBefore: '2026-09-12T13:00:00Z' },
			{ files: [file('new.md'), file('a.md')], nextBefore: '2026-09-12T14:00:00Z' },
			{ files: [file('c.md')], nextBefore: '2026-09-12T13:00:00Z' }
		);
		const feed = createVaultFeed({ api });
		await feed.load();
		await feed.loadMore();

		await feed.load({ silent: true });

		expect(request).toHaveBeenCalledTimes(4);
		expect(feed.files.map((f) => f.path)).toEqual(['new.md', 'a.md', 'c.md']);
		expect(feed.hasMore).toBe(true);
	});

	it('goes back to one page when the listing is asked for again', async () => {
		const page = { files: [file('a.md')], nextBefore: '2026-09-12T14:00:00Z' };
		const { api, request } = apiReturning(page, { files: [file('b.md')], nextBefore: null }, page);
		const feed = createVaultFeed({ api });
		await feed.load();
		await feed.loadMore();
		await feed.load();

		expect(request).toHaveBeenCalledTimes(3);
		expect(feed.files.map((f) => f.path)).toEqual(['a.md']);
	});

	it('waits for a silent reload, and pages on from its cursor', async () => {
		const { api, request } = apiReturning({
			files: [file('a.md')],
			nextBefore: '2026-09-12T14:00:00Z'
		});
		const feed = createVaultFeed({ api, limit: 30 });
		await feed.load();
		let answer = (_: unknown) => {};
		request.mockReturnValueOnce(
			new Promise((resolve) => {
				answer = resolve;
			})
		);
		request.mockResolvedValueOnce({ files: [file('a.md')], nextBefore: null });

		const reload = feed.load({ silent: true });
		const more = feed.loadMore();
		await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
		answer({ files: [file('new.md')], nextBefore: '2026-09-12T15:00:00Z' });
		await Promise.all([reload, more]);

		expect(request).toHaveBeenLastCalledWith(
			'/v1/vault/files?limit=30&before=2026-09-12T15%3A00%3A00Z',
			{ responseKeys: 'asIs' }
		);
		expect(feed.files.map((f) => f.path)).toEqual(['new.md', 'a.md']);
		expect(feed.loadingMore).toBe(false);
	});

	it('drops a page that belongs to the listing before a new filter', async () => {
		const { api, request } = apiReturning({
			files: [file('a.md')],
			nextBefore: '2026-09-12T14:00:00Z'
		});
		const feed = createVaultFeed({ api });
		await feed.load();
		let answer = (_: unknown) => {};
		request.mockReturnValueOnce(
			new Promise((resolve) => {
				answer = resolve;
			})
		);
		request.mockResolvedValueOnce({ files: [file('work/x.md')], nextBefore: null });

		const more = feed.loadMore();
		await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
		feed.space = 'work';
		await feed.load();
		answer({ files: [file('b.md')], nextBefore: null });
		await more;

		expect(feed.files.map((f) => f.path)).toEqual(['work/x.md']);
		expect(feed.loading).toBe(false);
	});

	it('does not start a page that was waiting when a new filter came', async () => {
		const { api, request } = apiReturning({
			files: [file('a.md')],
			nextBefore: '2026-09-12T14:00:00Z'
		});
		const feed = createVaultFeed({ api });
		await feed.load();
		let answer = (_: unknown) => {};
		request.mockReturnValueOnce(
			new Promise((resolve) => {
				answer = resolve;
			})
		);
		request.mockResolvedValueOnce({
			files: [file('work/x.md')],
			nextBefore: '2026-09-11T00:00:00Z'
		});

		const reload = feed.load({ silent: true });
		const more = feed.loadMore();
		await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
		feed.space = 'work';
		await feed.load();
		expect(feed.loadingMore).toBe(false);
		answer({ files: [file('a.md')], nextBefore: '2026-09-12T14:00:00Z' });
		await Promise.all([reload, more]);

		expect(request).toHaveBeenCalledTimes(3);
		expect(feed.files.map((f) => f.path)).toEqual(['work/x.md']);
		expect(feed.hasMore).toBe(true);
	});

	it('clears the rows of the old filter when a new listing fails', async () => {
		const { api, request } = apiReturning({
			files: [file('a.md')],
			nextBefore: '2026-09-12T14:00:00Z'
		});
		const feed = createVaultFeed({ api });
		await feed.load();
		request.mockRejectedValueOnce(new Error('offline'));
		feed.query = 'plan';
		await feed.load();

		expect(feed.files).toEqual([]);
		expect(feed.hasMore).toBe(false);
		expect(feed.error).toBe('offline');
	});

	describe('on a timer', () => {
		const at = (path: string, createdAt: string) => ({ ...file(path), createdAt });
		const first = {
			files: [at('d.md', '2026-09-14T00:00:00Z'), at('c.md', '2026-09-13T00:00:00Z')],
			nextBefore: '2026-09-13T00:00:00Z'
		};
		const second = {
			files: [at('b.md', '2026-09-12T00:00:00Z'), at('a.md', '2026-09-11T00:00:00Z')],
			nextBefore: '2026-09-11T00:00:00Z'
		};

		it('reads one page and keeps the older rows and the cursor', async () => {
			const { api, request } = apiReturning(first, second, {
				files: [at('e.md', '2026-09-15T00:00:00Z'), at('d.md', '2026-09-14T00:00:00Z')],
				nextBefore: '2026-09-14T00:00:00Z'
			});
			const feed = createVaultFeed({ api, limit: 2 });
			await feed.load();
			await feed.loadMore();
			await feed.load({ silent: true, newest: true });

			expect(request).toHaveBeenCalledTimes(3);
			expect(feed.files.map((f) => f.path)).toEqual(['e.md', 'd.md', 'c.md', 'b.md', 'a.md']);
			request.mockResolvedValueOnce({ files: [], nextBefore: null });
			await feed.loadMore();
			expect(request).toHaveBeenLastCalledWith(
				'/v1/vault/files?limit=2&before=2026-09-11T00%3A00%3A00Z',
				{ responseKeys: 'asIs' }
			);
		});

		it('reads every page when more came in than one page holds', async () => {
			const newer = {
				files: [at('g.md', '2026-09-17T00:00:00Z'), at('f.md', '2026-09-16T00:00:00Z')],
				nextBefore: '2026-09-16T00:00:00Z'
			};
			const { api, request } = apiReturning(first, second, newer, newer, first);
			const feed = createVaultFeed({ api, limit: 2 });
			await feed.load();
			await feed.loadMore();
			await feed.load({ silent: true, newest: true });

			expect(request).toHaveBeenCalledTimes(5);
			expect(feed.files.map((f) => f.path)).toEqual(['g.md', 'f.md', 'd.md', 'c.md']);
		});
	});

	it('keeps the rows and can try again when a page fails', async () => {
		const { api, request } = apiReturning({
			files: [file('a.md')],
			nextBefore: '2026-09-12T14:00:00Z'
		});
		const feed = createVaultFeed({ api });
		await feed.load();
		request.mockRejectedValueOnce(new Error('offline'));
		await feed.loadMore();
		expect(feed.error).toBe('offline');
		expect(feed.files).toHaveLength(1);

		request.mockResolvedValueOnce({ files: [file('b.md')], nextBefore: null });
		await feed.loadMore();
		expect(feed.error).toBeNull();
		expect(feed.files.map((f) => f.path)).toEqual(['a.md', 'b.md']);
	});

	it('does nothing when there is no cursor', async () => {
		const { api, request } = apiReturning({ files: [file('inbox/a.md')], nextBefore: null });
		const feed = createVaultFeed({ api });
		await feed.load();

		await feed.loadMore();

		expect(request).toHaveBeenCalledTimes(1);
	});
});

describe('optimistic rows', () => {
	it('shows a capture above the server rows before the listing knows it', async () => {
		const { api } = apiReturning({ files: [file('inbox/old.md')], nextBefore: null });
		const feed = createVaultFeed({ api });
		await feed.load();

		feed.prepend({ ...file('inbox/new.md'), pendingLabel: 'Saving…' });

		expect(feed.files.map((f) => f.path)).toEqual(['inbox/new.md', 'inbox/old.md']);
	});

	it('is replaced by the real row rather than doubling it', async () => {
		const { api, request } = apiReturning({ files: [], nextBefore: null });
		const feed = createVaultFeed({ api });
		await feed.load();
		feed.prepend({ ...file('inbox/new.md'), pendingLabel: 'Saving…' });

		request.mockResolvedValueOnce({ files: [file('inbox/new.md')], nextBefore: null });
		await feed.load({ silent: true });

		expect(feed.files.map((f) => f.path)).toEqual(['inbox/new.md']);
		// And it is the server's row now, not the placeholder.
		expect(feed.files[0].pendingLabel).toBeUndefined();
	});

	it('drops a row whose save failed', async () => {
		const { api } = apiReturning({ files: [], nextBefore: null });
		const feed = createVaultFeed({ api });
		await feed.load();

		feed.prepend({ ...file('inbox/doomed.md'), pendingLabel: 'Saving…' });
		feed.discard('inbox/doomed.md');

		expect(feed.files).toHaveLength(0);
	});
});

describe('isEnriching', () => {
	it('is false for a file with no enrichment status', () => {
		// Notes and uploads are not links; nothing is being fetched for them.
		const feed = createVaultFeed({ api: apiReturning().api });
		expect(feed.isEnriching(file('inbox/a.md'))).toBe(false);
	});

	it('follows the server rather than a timer', () => {
		const feed = createVaultFeed({ api: apiReturning().api });
		const pending = { ...file('inbox/link.md'), metadata: { enrichmentStatus: 'pending' } };
		const done = { ...file('inbox/link.md'), metadata: { enrichmentStatus: 'done' } };

		expect(feed.isEnriching(pending)).toBe(true);
		expect(feed.isEnriching(done)).toBe(false);
	});

	it('stops claiming to enrich when the server says it failed', () => {
		// The old heuristic could not see this at all: a failed enrichment
		// looked identical to a slow one, so the badge kept spinning.
		const feed = createVaultFeed({ api: apiReturning().api });
		const failed = { ...file('inbox/link.md'), metadata: { enrichmentStatus: 'failed' } };

		expect(feed.isEnriching(failed)).toBe(false);
	});

	it('covers the gap between the 202 and the first refetch', async () => {
		// The file exists the moment the server answers, but the listing has
		// not caught up, so it carries no metadata yet.
		const { api } = apiReturning({ files: [], nextBefore: null });
		const feed = createVaultFeed({ api });
		await feed.load();
		feed.markEnriching('inbox/link.md');

		expect(feed.isEnriching(file('inbox/link.md'))).toBe(true);
	});

	it('hands over to the server once the row is listed', async () => {
		const { api, request } = apiReturning({ files: [], nextBefore: null });
		const feed = createVaultFeed({ api });
		await feed.load();
		feed.markEnriching('inbox/link.md');

		const listed = { ...file('inbox/link.md'), metadata: { enrichmentStatus: 'done' } };
		request.mockResolvedValueOnce({ files: [listed], nextBefore: null });
		await feed.load({ silent: true });

		expect(feed.isEnriching(listed)).toBe(false);
	});
});

describe('remove', () => {
	/**
	 * Delete is not undoable on the server — it also drops the memories derived
	 * from the file (`VaultController.delete`). So "undo" here is a window
	 * before the request is sent, not a request that puts anything back.
	 */
	it('hides the row immediately but has not asked the server yet', async () => {
		const { api, request } = apiReturning({ files: [file('inbox/a.md')], nextBefore: null });
		const feed = createVaultFeed({ api });
		await feed.load();

		feed.remove('inbox/a.md');

		expect(feed.files).toHaveLength(0);
		expect(request).toHaveBeenCalledTimes(1); // still just the load
	});

	it('sends the delete once the window closes', async () => {
		vi.useFakeTimers();
		try {
			const { api, request } = apiReturning({ files: [file('inbox/a.md')], nextBefore: null });
			const feed = createVaultFeed({ api });
			await feed.load();

			request.mockResolvedValueOnce(undefined);
			feed.remove('inbox/a.md', { delayMs: 5_000 });
			await vi.advanceTimersByTimeAsync(5_000);

			expect(request).toHaveBeenLastCalledWith('/v1/vault/files/inbox/a.md', {
				method: 'DELETE'
			});
			expect(feed.files).toHaveLength(0);
		} finally {
			vi.useRealTimers();
		}
	});

	it('undo inside the window puts the row back and never calls the server', async () => {
		vi.useFakeTimers();
		try {
			const { api, request } = apiReturning({ files: [file('inbox/a.md')], nextBefore: null });
			const feed = createVaultFeed({ api });
			await feed.load();

			feed.remove('inbox/a.md', { delayMs: 5_000 });
			expect(feed.undoRemove('inbox/a.md')).toBe(true);
			await vi.advanceTimersByTimeAsync(10_000);

			expect(feed.files.map((f) => f.path)).toEqual(['inbox/a.md']);
			expect(request).toHaveBeenCalledTimes(1);
		} finally {
			vi.useRealTimers();
		}
	});

	it('stays hidden while pending even when a background poll lists it again', async () => {
		const { api, request } = apiReturning({ files: [file('inbox/a.md')], nextBefore: null });
		const feed = createVaultFeed({ api });
		await feed.load();
		feed.remove('inbox/a.md', { delayMs: 60_000 });

		// The 30s revalidate poll runs against a server that still has the file.
		request.mockResolvedValueOnce({ files: [file('inbox/a.md')], nextBefore: null });
		await feed.load({ silent: true });

		expect(feed.files).toHaveLength(0);
	});

	it('puts the row back and says why when the delete is refused', async () => {
		const { api, request } = apiReturning({ files: [file('inbox/a.md')], nextBefore: null });
		const feed = createVaultFeed({ api });
		await feed.load();

		request.mockRejectedValueOnce(new Error('vault file not found'));
		feed.remove('inbox/a.md');
		await feed.flushRemovals();

		expect(feed.files.map((f) => f.path)).toEqual(['inbox/a.md']);
		expect(feed.error).toBe('vault file not found');
	});

	it('flushes a pending delete on demand, for a page that is going away', async () => {
		const { api, request } = apiReturning({ files: [file('inbox/a.md')], nextBefore: null });
		const feed = createVaultFeed({ api });
		await feed.load();

		request.mockResolvedValueOnce(undefined);
		feed.remove('inbox/a.md', { delayMs: 60_000 });
		await feed.flushRemovals();

		expect(request).toHaveBeenLastCalledWith('/v1/vault/files/inbox/a.md', { method: 'DELETE' });
	});
});

describe('update', () => {
	const sized = (sizeBytes: number) => (row: VaultFile) => ({ ...row, sizeBytes });

	/** A feed showing a.md and b.md, with a silent reload under way. */
	async function reloading() {
		const { api, request } = apiReturning({ files: [file('a.md'), file('b.md')] });
		const feed = createVaultFeed({ api });
		await feed.load();
		let answer = (_: unknown) => {};
		request.mockReturnValueOnce(
			new Promise((resolve) => {
				answer = resolve;
			})
		);
		const reload = feed.load({ silent: true });
		await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
		return { feed, reload, answer };
	}
	const sizes = (feed: ReturnType<typeof createVaultFeed>) => feed.files.map((f) => f.sizeBytes);

	it('changes that row at once, and no other', async () => {
		const { api } = apiReturning({ files: [file('a.md'), file('b.md')] });
		const feed = createVaultFeed({ api });
		await feed.load();
		feed.update('a.md', sized(7));
		expect(sizes(feed)).toEqual([7, 120]);
		feed.update('not-listed.md', sized(9));
		expect(sizes(feed)).toEqual([7, 120]);
	});

	it('survives a reload that started before the write', async () => {
		const { feed, reload, answer } = await reloading();
		feed.update('a.md', sized(7));
		answer({ files: [file('new.md'), file('a.md'), file('b.md')] });
		await reload;
		await vi.waitFor(() => expect(sizes(feed)).toEqual([120, 7, 120]));
	});

	it('keeps the later of two changes', async () => {
		const { feed, reload, answer } = await reloading();
		feed.update('a.md', sized(7));
		feed.update('a.md', sized(8));
		answer({ files: [file('a.md'), file('b.md')] });
		await reload;
		await vi.waitFor(() => expect(sizes(feed)).toEqual([8, 120]));
	});

	it('gives way to a reload that started after it', async () => {
		const { api, request } = apiReturning({ files: [file('a.md')] });
		const feed = createVaultFeed({ api });
		await feed.load();
		feed.update('a.md', sized(7));
		request.mockResolvedValueOnce({ files: [file('a.md', 300)] });
		await feed.load({ silent: true });
		expect(sizes(feed)).toEqual([300]);
	});
});

describe('rename', () => {
	it('moves the file and shows the row at its new path', async () => {
		const { api, request } = apiReturning({ files: [file('inbox/draft.md')], nextBefore: null });
		const feed = createVaultFeed({ api });
		await feed.load();

		request.mockResolvedValueOnce(file('inbox/final.md'));
		await feed.rename('inbox/draft.md', 'inbox/final.md');

		expect(request).toHaveBeenLastCalledWith('/v1/vault/files/move', {
			method: 'POST',
			body: { path: 'inbox/draft.md', newPath: 'inbox/final.md' }
		});
		expect(feed.files.map((f) => f.path)).toEqual(['inbox/final.md']);
	});

	it('keeps the old row and surfaces the conflict when the destination exists', async () => {
		const { api, request } = apiReturning({ files: [file('inbox/draft.md')], nextBefore: null });
		const feed = createVaultFeed({ api });
		await feed.load();

		request.mockRejectedValueOnce(new Error('destination path already exists'));
		await feed.rename('inbox/draft.md', 'inbox/taken.md');

		expect(feed.files.map((f) => f.path)).toEqual(['inbox/draft.md']);
		expect(feed.error).toBe('destination path already exists');
	});

	it("surfaces the Go server's reason when it refuses a rename", async () => {
		const { api, request } = apiReturning({ files: [file('inbox/draft.md')], nextBefore: null });
		const feed = createVaultFeed({ api });
		await feed.load();

		const body = { error: { message: 'path contains illegal characters' } };
		request.mockRejectedValueOnce(
			APIError.httpError(400, new TextEncoder().encode(JSON.stringify(body)))
		);
		expect(await feed.rename('inbox/draft.md', 'inbox/a+b.md')).toBe(false);
		expect(feed.error).toBe('path contains illegal characters');
	});

	it('does nothing when the name did not change', async () => {
		const { api, request } = apiReturning({ files: [file('inbox/a.md')], nextBefore: null });
		const feed = createVaultFeed({ api });
		await feed.load();

		await feed.rename('inbox/a.md', 'inbox/a.md');

		expect(request).toHaveBeenCalledTimes(1);
	});
});
