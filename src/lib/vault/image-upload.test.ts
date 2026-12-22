import { describe, expect, it, vi } from 'vitest';
import type { RequestOptions } from '#lib/api/client.js';
import { APIError } from '#lib/api/errors.js';
import { MAX_IMAGE_BYTES, imageExtension, imageName, uploadNoteImage } from './image-upload';

const NOW = new Date(2026, 11, 22, 7, 5, 9);
const png = (name = 'image.png') =>
	new File([new Uint8Array([1, 2, 3])], name, { type: 'image/png' });

describe('imageExtension', () => {
	it.each([
		['image.png', 'image/png', 'png'],
		['photo.jpeg', 'image/jpeg', 'jpg'],
		// The type wins: the server checks that both agree.
		['photo.png', 'image/webp', 'webp'],
		['IMG_1.HEIC', '', 'heic'],
		['scan.jpeg', '', 'jpg'],
		['drawing.svg', 'image/svg+xml', null],
		['notes.txt', '', null]
	])('%s (%s) → %s', (name, type, expected) => {
		expect(imageExtension({ name, type })).toBe(expected);
	});
});

describe('uploadNoteImage', () => {
	it("sends the bytes under a name of its own, to the note's Space", async () => {
		const request = vi.fn<(path: string, options?: RequestOptions) => Promise<never>>();
		request.mockResolvedValue({ path: 'work/image-x.png' } as never);
		const file = png();
		await expect(uploadNoteImage({ request }, file, 'space-1', NOW)).resolves.toBe(
			'work/image-x.png'
		);
		const [path, options] = request.mock.calls[0];
		const url = new URL(path, 'https://x');
		expect(url.searchParams.get('path')).toMatch(/^inbox\/image-20261222-070509-[0-9a-f]{6}\.png$/);
		expect(url.searchParams.get('space_id')).toBe('space-1');
		expect(url.searchParams.get('processed')).toBe('true');
		expect(url.searchParams.has('note')).toBe(false);
		expect(options).toMatchObject({
			method: 'POST',
			headers: { 'Content-Type': 'image/png', 'If-None-Match': '*' }
		});
		expect(options?.rawBody).toBe(file);
	});

	it('refuses other files and big ones before sending anything', async () => {
		const request = vi.fn();
		const svg = new File(['<svg/>'], 'a.svg', { type: 'image/svg+xml' });
		await expect(uploadNoteImage({ request }, svg, null)).rejects.toThrow('a.svg is not a PNG');
		const big = png('big.png');
		Object.defineProperty(big, 'size', { value: MAX_IMAGE_BYTES + 1 });
		await expect(uploadNoteImage({ request }, big, null)).rejects.toThrow('big.png is over 10 MB');
		expect(request).not.toHaveBeenCalled();
	});

	it('says which image failed', async () => {
		const request = vi.fn().mockRejectedValue(APIError.unauthorized());
		await expect(uploadNoteImage({ request }, png('a.png'), null)).rejects.toThrow(
			/^Could not add a\.png\. ./
		);
	});
});

it('names an image by date and time', () => {
	expect(imageName('gif', NOW, 'abc123')).toBe('image-20261222-070509-abc123.gif');
});
