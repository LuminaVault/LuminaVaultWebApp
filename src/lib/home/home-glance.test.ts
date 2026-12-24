import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '#lib/api/client.js';
import { createHomeGlance } from '#lib/home/home-glance.svelte.js';

const request = vi.fn();
const api = { request } as unknown as ApiClient;

const PENDING = '/v1/memory-compile/pending';

function servePending(pendingFiles: number) {
	request.mockImplementation(async (path: string) => {
		if (path === PENDING) return { pendingFiles };
		throw new Error(`unexpected path ${path}`);
	});
}

/** The compile is down, and so is everything else: nothing re-reads the count. */
function failEverything() {
	request.mockImplementation(async () => {
		throw new Error('server down');
	});
}

describe('HomeGlance', () => {
	beforeEach(() => {
		request.mockReset();
	});

	it('counts what is not learned yet, from one endpoint', async () => {
		servePending(2);
		const glance = createHomeGlance({ api });
		await glance.load();

		expect(glance.unlearned).toBe(2);
		expect(request.mock.calls).toEqual([[PENDING]]);
	});

	it('compiles the pending files and re-reads the count', async () => {
		let pendingFiles = 2;
		request.mockImplementation(async (path: string, options?: { method?: string }) => {
			if (path === PENDING) return { pendingFiles };
			if (path === '/v1/memory-compile' && options?.method === 'POST') {
				pendingFiles = 0;
				return { memoriesIngested: 2 };
			}
			throw new Error(`unexpected path ${path}`);
		});

		const glance = createHomeGlance({ api });
		await glance.load();
		expect(glance.unlearned).toBe(2);

		await glance.syncAndLearn();

		expect(request).toHaveBeenCalledWith('/v1/memory-compile', { method: 'POST', body: {} });
		expect(glance.unlearned).toBe(0);
		expect(glance.syncing).toBe(false);
	});

	it('keeps the count and says so when the compile fails', async () => {
		servePending(1);
		const glance = createHomeGlance({ api });
		await glance.load();

		failEverything();
		await glance.syncAndLearn();

		expect(glance.syncing).toBe(false);
		expect(glance.syncFailed).toBe(true);
		// A row that disappeared is what a compile that worked looks like, so a
		// failure has to leave the count — and the row — exactly where it was.
		expect(glance.unlearned).toBe(1);
	});

	it('drops the failed-sync notice once a fresh count arrives', async () => {
		servePending(1);
		const glance = createHomeGlance({ api });
		await glance.load();

		failEverything();
		await glance.syncAndLearn();
		expect(glance.syncFailed).toBe(true);

		servePending(1);
		await glance.load({ silent: true });

		expect(glance.syncFailed).toBe(false);
	});

	it('offers nothing when the count is unknown', async () => {
		failEverything();
		const glance = createHomeGlance({ api });
		await glance.load();

		expect(glance.pending.status).toBe('failed');
		expect(glance.unlearned).toBe(0);
	});

	it('offers nothing while the count is still in flight', async () => {
		servePending(2);
		const glance = createHomeGlance({ api });

		const loading = glance.load();
		expect(glance.unlearned).toBe(0);

		await loading;
		expect(glance.unlearned).toBe(2);
	});

	it('leaves the loaded count on screen during a silent reload', async () => {
		servePending(4);
		const glance = createHomeGlance({ api });
		await glance.load();

		const silent = glance.load({ silent: true });

		// A background poll must not blink the row away.
		expect(glance.unlearned).toBe(4);

		await silent;
		expect(glance.unlearned).toBe(4);
	});
});
