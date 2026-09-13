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
import type { ApiClient } from '$lib/api/client';
import type { VaultFile } from '$lib/parity/types';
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

		expect(request).toHaveBeenCalledWith('/v1/vault/files?limit=30');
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
			'/v1/vault/files?limit=30&before=2026-09-12T14%3A00%3A00Z'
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
	const START = 1_000_000;

	it('is false for a file nobody marked', () => {
		const feed = createVaultFeed({ api: apiReturning().api });
		expect(feed.isEnriching(file('inbox/a.md'), START)).toBe(false);
	});

	it('holds the badge while the placeholder is unchanged', async () => {
		const { api } = apiReturning({ files: [file('inbox/link.md', 118)], nextBefore: null });
		const feed = createVaultFeed({ api });
		feed.markEnriching('inbox/link.md', START);
		await feed.load();

		expect(feed.isEnriching(file('inbox/link.md', 118), START + 2_000)).toBe(true);
	});

	it('drops the badge once the file has actually been rewritten', async () => {
		// Enrichment status never reaches the client, so a changed size is the
		// only evidence available that the rewrite landed.
		const { api, request } = apiReturning({
			files: [file('inbox/link.md', 118)],
			nextBefore: null
		});
		const feed = createVaultFeed({ api });
		feed.markEnriching('inbox/link.md', START);
		await feed.load();

		request.mockResolvedValueOnce({ files: [file('inbox/link.md', 2_400)], nextBefore: null });
		await feed.load({ silent: true });

		expect(feed.isEnriching(file('inbox/link.md', 2_400), START + 4_000)).toBe(false);
	});

	it('stops claiming to know after the TTL', async () => {
		const { api } = apiReturning({ files: [file('inbox/link.md', 118)], nextBefore: null });
		const feed = createVaultFeed({ api });
		feed.markEnriching('inbox/link.md', START);
		await feed.load();

		// Enrichment can fail silently. A badge that never clears is a lie.
		expect(feed.isEnriching(file('inbox/link.md', 118), START + 61_000)).toBe(false);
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

			expect(request).toHaveBeenLastCalledWith('/v1/vault/files/inbox%2Fa.md', {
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

		expect(request).toHaveBeenLastCalledWith('/v1/vault/files/inbox%2Fa.md', { method: 'DELETE' });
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

	it('does nothing when the name did not change', async () => {
		const { api, request } = apiReturning({ files: [file('inbox/a.md')], nextBefore: null });
		const feed = createVaultFeed({ api });
		await feed.load();

		await feed.rename('inbox/a.md', 'inbox/a.md');

		expect(request).toHaveBeenCalledTimes(1);
	});
});
