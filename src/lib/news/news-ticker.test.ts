import { describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '#lib/api/client.js';
import { createNewsTicker, timeAgo } from '#lib/news/news-ticker.svelte.js';

/**
 * One mock per test rather than a shared `vi.fn()` reset in `beforeEach`:
 * under vitest 4 a shared mock whose implementation rejects is reported as an
 * unhandled error even though the store catches it.
 */
function apiThat(impl: (path: string) => Promise<unknown>) {
	const request = vi.fn(impl);
	return { api: { request } as unknown as ApiClient, request };
}

function memoryStorage() {
	const map = new Map<string, string>();
	return {
		getItem: (k: string) => map.get(k) ?? null,
		setItem: (k: string, v: string) => void map.set(k, v),
		map
	};
}

const now = Date.parse('2026-09-17T12:00:00Z');
const response = {
	items: [
		{
			id: 'a',
			title: 'Ceasefire talks resume',
			url: 'https://bbc.example/a',
			source: 'BBC News',
			publishedAt: '2026-09-17T10:00:00Z'
		},
		{ id: 'b', title: 'Markets open higher', source: 'NPR', publishedAt: '2026-09-17T11:30:00Z' }
	],
	stale: false,
	generatedAt: '2026-09-17T12:00:00Z'
};

describe('NewsTicker', () => {
	it('loads, exposes items, writes a snapshot', async () => {
		const { api, request } = apiThat(async () => response);
		const storage = memoryStorage();
		const ticker = createNewsTicker({ api, storage, now: () => now });
		expect(ticker.ticker.status).toBe('loading');
		await ticker.load();
		expect(request).toHaveBeenCalledWith('/v1/news/ticker?limit=20');
		expect(ticker.items.map((i) => i.id)).toEqual(['a', 'b']);
		expect(ticker.hidden).toBe(false);
		expect(ticker.relative(ticker.items[0])).toBe('2h');
		expect(storage.map.has('lv-news-ticker-snapshot')).toBe(true);
	});

	it('paints the snapshot first and keeps it when the network fails', async () => {
		const storage = memoryStorage();
		storage.setItem('lv-news-ticker-snapshot', JSON.stringify(response));
		const { api } = apiThat(async () => {
			throw new Error('offline');
		});
		const ticker = createNewsTicker({ api, storage, now: () => now });
		expect(ticker.items).toHaveLength(2);
		expect(ticker.fromSnapshot).toBe(true);
		await ticker.load();
		expect(ticker.items).toHaveLength(2);
		expect(ticker.stale).toBe(true);
		expect(ticker.hidden).toBe(false);
	});

	it.each([404, 409])('hides on %d', async (status) => {
		const { api } = apiThat(async () => {
			throw Object.assign(new Error('nope'), { status });
		});
		const ticker = createNewsTicker({ api, storage: memoryStorage() });
		await ticker.load();
		expect(ticker.installed).toBe(false);
		expect(ticker.hidden).toBe(true);
	});

	it('fails quietly without a snapshot', async () => {
		const { api } = apiThat(async () => {
			throw new Error('boom');
		});
		const ticker = createNewsTicker({ api, storage: memoryStorage() });
		await ticker.load();
		expect(ticker.ticker.status).toBe('failed');
		expect(ticker.hidden).toBe(true);
	});
});

describe('timeAgo', () => {
	it('is coarse', () => {
		expect(timeAgo('2026-09-17T11:59:30Z', now)).toBe('now');
		expect(timeAgo('2026-09-17T11:15:00Z', now)).toBe('45m');
		expect(timeAgo('2026-09-16T12:00:00Z', now)).toBe('1d');
		expect(timeAgo('garbage', now)).toBe('');
	});
});
