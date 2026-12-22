import { describe, expect, it, vi } from 'vitest';
import { APIError } from '#lib/api/errors.js';
import { loadPatiently, loadVaultImage } from './note-images';

const note = { path: 'work/plan.md', spaceId: 'space-work' };
const picture = new Blob(['x'], { type: 'image/png' });
const running = () => false;

describe('loadPatiently', () => {
	it('waits as long as the server asks, then tries again', async () => {
		const sleep = vi.fn(async () => {});
		const load = vi
			.fn<() => Promise<Blob | null>>()
			.mockRejectedValueOnce(APIError.rateLimited(7))
			.mockRejectedValueOnce(APIError.rateLimited(null))
			.mockResolvedValue(picture);
		await expect(loadPatiently(load, running, sleep)).resolves.toBe(picture);
		expect(sleep.mock.calls).toEqual([[7000], [20000]]);
	});

	it('gives up in the end, and at once on any other error', async () => {
		const sleep = vi.fn(async () => {});
		const busy = vi.fn(() => Promise.reject(APIError.rateLimited(1)));
		await expect(loadPatiently(busy, running, sleep)).rejects.toMatchObject({
			kind: 'rateLimited'
		});
		expect(busy).toHaveBeenCalledTimes(4);
		const refused = vi.fn(() => Promise.reject(APIError.unauthorized()));
		await expect(loadPatiently(refused, running, sleep)).rejects.toMatchObject({
			kind: 'unauthorized'
		});
		expect(refused).toHaveBeenCalledTimes(1);
	});

	it('does not come back for a note that was closed while waiting', async () => {
		let closed = false;
		const load = vi.fn(() => Promise.reject(APIError.rateLimited(1)));
		const sleep = async () => {
			closed = true;
		};
		await expect(loadPatiently(load, () => closed, sleep)).resolves.toBeNull();
		expect(load).toHaveBeenCalledTimes(1);
	});
});

it('looks for a bare name once, and takes the closest', async () => {
	const requestBlob = vi.fn(async () => picture);
	const request = vi.fn(async () => ({
		files: [{ path: 'zoo/a.png' }, { path: 'work/a.png', spaceId: 'space-work' }]
	}));
	const api = { request, requestBlob } as unknown as Parameters<typeof loadVaultImage>[0];
	await expect(loadVaultImage(api, { target: 'a.png', embed: true }, note)).resolves.toBe(picture);
	expect(request).toHaveBeenCalledTimes(1);
	expect(requestBlob.mock.calls).toEqual([['/v1/vault/files/work/a.png']]);
});
