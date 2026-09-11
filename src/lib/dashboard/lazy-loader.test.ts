import { describe, expect, it, vi } from 'vitest';
import { createLazyLoader } from './lazy-loader';

describe('createLazyLoader', () => {
	it('caches a resolved value and never calls load again', async () => {
		const load = vi.fn().mockResolvedValue('chart-ctor');
		const loadOnce = createLazyLoader(load);

		await expect(loadOnce()).resolves.toBe('chart-ctor');
		await expect(loadOnce()).resolves.toBe('chart-ctor');
		await expect(loadOnce()).resolves.toBe('chart-ctor');

		expect(load).toHaveBeenCalledTimes(1);
	});

	it('shares one in-flight call across concurrent callers', async () => {
		let resolve!: (value: string) => void;
		const load = vi.fn(
			() =>
				new Promise<string>((r) => {
					resolve = r;
				})
		);
		const loadOnce = createLazyLoader(load);

		const first = loadOnce();
		const second = loadOnce();
		resolve('chart-ctor');

		await expect(first).resolves.toBe('chart-ctor');
		await expect(second).resolves.toBe('chart-ctor');
		expect(load).toHaveBeenCalledTimes(1);
	});

	it('does not cache a rejection — the next call retries the load', async () => {
		const load = vi
			.fn<() => Promise<string>>()
			.mockRejectedValueOnce(new Error('chunk load failed'))
			.mockResolvedValueOnce('chart-ctor');
		const loadOnce = createLazyLoader(load);

		await expect(loadOnce()).rejects.toThrow('chunk load failed');
		expect(load).toHaveBeenCalledTimes(1);

		// A rejected promise left cached would be replayed forever — this is
		// the exact bug the fix addresses: the second call must actually
		// invoke `load` again, not just re-throw the same dead promise.
		await expect(loadOnce()).resolves.toBe('chart-ctor');
		expect(load).toHaveBeenCalledTimes(2);

		// And now that it has succeeded, it goes back to being cached.
		await expect(loadOnce()).resolves.toBe('chart-ctor');
		expect(load).toHaveBeenCalledTimes(2);
	});

	it('does not cache a rejection when two callers race the same failed attempt', async () => {
		const load = vi
			.fn<() => Promise<string>>()
			.mockRejectedValueOnce(new Error('chunk load failed'))
			.mockResolvedValueOnce('chart-ctor');
		const loadOnce = createLazyLoader(load);

		const [firstResult, secondResult] = await Promise.allSettled([loadOnce(), loadOnce()]);
		expect(firstResult.status).toBe('rejected');
		expect(secondResult.status).toBe('rejected');
		expect(load).toHaveBeenCalledTimes(1);

		await expect(loadOnce()).resolves.toBe('chart-ctor');
		expect(load).toHaveBeenCalledTimes(2);
	});
});
