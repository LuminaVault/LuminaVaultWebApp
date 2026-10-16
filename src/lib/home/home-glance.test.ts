import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '#lib/api/client.js';
import { createHomeGlance } from '#lib/home/home-glance.svelte.js';

const request = vi.fn();
const api = { request } as unknown as ApiClient;

/** The three GETs the strip lives on, each answering with the given numbers. */
function serveGets({
	memoriesToday = 0,
	streakDays = 0,
	pendingFiles = 0,
	revisit = 0
}: {
	memoriesToday?: number;
	streakDays?: number;
	pendingFiles?: number;
	revisit?: number;
} = {}) {
	request.mockImplementation(async (path: string) => {
		if (path.startsWith('/v1/dashboard/home')) return { memoriesToday, streakDays };
		if (path === '/v1/memory-compile/pending') return { pendingFiles };
		if (path === '/v1/me/resurface?limit=10')
			return { items: Array.from({ length: revisit }, () => ({})) };
		throw new Error(`unexpected path ${path}`);
	});
}

describe('HomeGlance', () => {
	beforeEach(() => {
		request.mockReset();
	});

	it('loads the three tiles and recommends a sync while files are unlearned', async () => {
		serveGets({ memoriesToday: 4, streakDays: 3, pendingFiles: 2, revisit: 5 });

		const glance = createHomeGlance({ api });
		await glance.load();

		expect(glance.summary).toEqual({
			status: 'loaded',
			value: { memoriesToday: 4, streakDays: 3 }
		});
		expect(glance.pending).toEqual({ status: 'loaded', value: 2 });
		expect(glance.revisit).toEqual({ status: 'loaded', value: 5 });
		expect(request).toHaveBeenCalledWith('/v1/dashboard/home?period=today');
		// Learning what is already captured comes before re-reading it.
		expect(glance.recommendation).toEqual({ kind: 'sync', count: 2 });
	});

	it('counts what is waiting to resurface, not the today snapshot', async () => {
		// `/v1/me/today` never carries `memories`, which is why the tile used
		// to read 0 for everyone. It must not be asked at all now.
		request.mockImplementation(async (path: string) => {
			if (path.startsWith('/v1/dashboard/home')) return { memoriesToday: 0, streakDays: 0 };
			if (path === '/v1/memory-compile/pending') return { pendingFiles: 0 };
			if (path === '/v1/me/resurface?limit=10')
				return {
					items: [
						{ memoryId: 'a', snippet: 'A', createdAt: '', reason: 'due', why: '' },
						{ memoryId: 'b', snippet: 'B', createdAt: '', reason: 'fading', why: '' }
					]
				};
			throw new Error(`unexpected path ${path}`);
		});

		const glance = createHomeGlance({ api });
		await glance.load();

		expect(glance.revisit).toEqual({ status: 'loaded', value: 2 });
		expect(request).not.toHaveBeenCalledWith('/v1/me/today');
		expect(glance.recommendation).toEqual({ kind: 'review', count: 2 });
	});

	it('recommends a review once nothing is left to learn', async () => {
		serveGets({ memoriesToday: 1, streakDays: 1, pendingFiles: 0, revisit: 3 });

		const glance = createHomeGlance({ api });
		await glance.load();

		expect(glance.recommendation).toEqual({ kind: 'review', count: 3 });
	});

	it('recommends nothing when there is nothing pending and nothing to revisit', async () => {
		serveGets({ memoriesToday: 1, streakDays: 1, pendingFiles: 0, revisit: 0 });

		const glance = createHomeGlance({ api });
		await glance.load();

		expect(glance.recommendation).toBeNull();
	});

	it('keeps the other tiles when one endpoint fails', async () => {
		request.mockImplementation(async (path: string) => {
			if (path.startsWith('/v1/dashboard/home')) throw new Error('summary unavailable');
			if (path === '/v1/memory-compile/pending') return { pendingFiles: 0 };
			if (path === '/v1/me/resurface?limit=10') return { items: [{}] };
			throw new Error(`unexpected path ${path}`);
		});

		const glance = createHomeGlance({ api });
		await glance.load();

		expect(glance.summary.status).toBe('failed');
		expect(glance.pending.status).toBe('loaded');
		expect(glance.revisit.status).toBe('loaded');
		// One dead endpoint must not take the whole strip off screen.
		expect(glance.allTilesFailed).toBe(false);
		expect(glance.recommendation).toEqual({ kind: 'review', count: 1 });
	});

	it('reports every tile failed only when both tile endpoints are down', async () => {
		request.mockImplementation(async (path: string) => {
			if (path === '/v1/memory-compile/pending') return { pendingFiles: 0 };
			throw new Error('server down');
		});

		const glance = createHomeGlance({ api });
		await glance.load();

		expect(glance.allTilesFailed).toBe(true);
	});

	it('compiles the pending files and re-reads the count', async () => {
		let pendingFiles = 2;
		request.mockImplementation(async (path: string, options?: { method?: string }) => {
			if (path.startsWith('/v1/dashboard/home')) return { memoriesToday: 0, streakDays: 0 };
			if (path === '/v1/memory-compile/pending') return { pendingFiles };
			if (path === '/v1/me/resurface?limit=10') return { items: [] };
			if (path === '/v1/memory-compile' && options?.method === 'POST') {
				pendingFiles = 0;
				return { memoriesIngested: 2 };
			}
			throw new Error(`unexpected path ${path}`);
		});

		const glance = createHomeGlance({ api });
		await glance.load();
		expect(glance.recommendation).toEqual({ kind: 'sync', count: 2 });

		await glance.syncAndLearn();

		expect(request).toHaveBeenCalledWith('/v1/memory-compile', { method: 'POST', body: {} });
		expect(glance.pending).toEqual({ status: 'loaded', value: 0 });
		expect(glance.recommendation).toBeNull();
		expect(glance.syncing).toBe(false);
	});

	it('keeps the sync row and says so when the compile fails', async () => {
		serveGets({ pendingFiles: 1, revisit: 3 });
		const glance = createHomeGlance({ api });
		await glance.load();

		request.mockImplementation(async (path: string) => {
			if (path === '/v1/memory-compile') throw new Error('compile unavailable');
			throw new Error(`unexpected path ${path}`);
		});
		await glance.syncAndLearn();

		expect(glance.syncing).toBe(false);
		expect(glance.syncFailed).toBe(true);
		// A row that disappeared is what a compile that worked looks like, so a
		// failure has to leave the count — and the row — exactly where it was.
		expect(glance.pending).toEqual({ status: 'loaded', value: 1 });
		expect(glance.recommendation).toEqual({ kind: 'sync', count: 1 });
	});

	it('drops the failed-sync notice once a fresh count arrives', async () => {
		serveGets({ pendingFiles: 1 });
		const glance = createHomeGlance({ api });
		await glance.load();

		request.mockImplementation(async (path: string) => {
			if (path === '/v1/memory-compile') throw new Error('compile unavailable');
			throw new Error(`unexpected path ${path}`);
		});
		await glance.syncAndLearn();
		expect(glance.syncFailed).toBe(true);

		serveGets({ pendingFiles: 1 });
		await glance.load({ silent: true });

		expect(glance.syncFailed).toBe(false);
	});

	it('recommends nothing when the pending count is unknown', async () => {
		request.mockImplementation(async (path: string) => {
			if (path.startsWith('/v1/dashboard/home')) return { memoriesToday: 2, streakDays: 2 };
			if (path === '/v1/memory-compile/pending') throw new Error('count unavailable');
			if (path === '/v1/me/resurface?limit=10') return { items: [{}, {}, {}] };
			throw new Error(`unexpected path ${path}`);
		});

		const glance = createHomeGlance({ api });
		await glance.load();

		expect(glance.pending.status).toBe('failed');
		// An unknown count is not a zero: recommending a review here would say
		// the vault is caught up when it may have unlearned files in it.
		expect(glance.recommendation).toBeNull();
		// The tiles are unaffected — the count has no tile of its own.
		expect(glance.revisit).toEqual({ status: 'loaded', value: 3 });
		expect(glance.allTilesFailed).toBe(false);
	});

	it('recommends nothing while the counts are still in flight', async () => {
		serveGets({ pendingFiles: 2, revisit: 3 });
		const glance = createHomeGlance({ api });

		const loading = glance.load();
		expect(glance.recommendation).toBeNull();

		await loading;
		expect(glance.recommendation).toEqual({ kind: 'sync', count: 2 });
	});

	it('leaves the loaded numbers on screen during a silent reload', async () => {
		serveGets({ memoriesToday: 4, streakDays: 3 });
		const glance = createHomeGlance({ api });
		await glance.load();

		const silent = glance.load({ silent: true });

		// A background poll must not blink the numbers back to em dashes.
		expect(glance.summary.status).toBe('loaded');

		await silent;
		expect(glance.summary.status).toBe('loaded');
	});
});
