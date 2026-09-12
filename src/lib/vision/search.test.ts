/**
 * The client-side guards on visual search.
 *
 * They mirror the server's allowlist and 8 MB cap on purpose. Rejecting here
 * costs one file read; letting it through costs an upload of up to 8 MB before
 * the server answers 415 or 413 — on a phone, over mobile data, for a file
 * that was never going to work.
 *
 * The messages are asserted, not just the rejection, because "that did not
 * work" is not something anyone can act on: a wrong type and an oversized
 * image have different fixes.
 */

import { describe, expect, it } from 'vitest';
import { ACCEPTED_IMAGE_TYPES, MAX_IMAGE_BYTES, formatMegabytes, rejectImage } from './search';

function file(type: string, size: number, name = 'shot.png'): File {
	const blob = new Blob([new Uint8Array(1)], { type });
	// Size is faked rather than allocating 8 MB in a test.
	Object.defineProperty(blob, 'size', { value: size });
	return Object.assign(blob, { name, lastModified: 0 }) as File;
}

describe('rejectImage', () => {
	it('accepts every type the server accepts', () => {
		for (const type of ACCEPTED_IMAGE_TYPES) {
			expect(rejectImage(file(type, 1024)), type).toBeNull();
		}
	});

	it('rejects a type the server would refuse, and says which', () => {
		const rejection = rejectImage(file('application/pdf', 1024, 'notes.pdf'));
		expect(rejection?.reason).toBe('type');
		expect(rejection?.message).toContain('application/pdf');
		expect(rejection?.message).toContain('PNG');
	});

	it('names the problem when the OS could not infer a type at all', () => {
		// An empty `type` is common for files dragged from odd sources; the
		// server gates on the header, so a guess would just fail later.
		const rejection = rejectImage(file('', 1024, 'mystery'));
		expect(rejection?.reason).toBe('type');
		expect(rejection?.message).toContain('unknown type');
	});

	it('rejects an image over the cap and quotes both sizes', () => {
		const rejection = rejectImage(file('image/png', MAX_IMAGE_BYTES + 1));
		expect(rejection?.reason).toBe('size');
		expect(rejection?.message).toContain('8.0 MB');
	});

	it('allows an image exactly at the cap', () => {
		// The server's check is `> max`, so the boundary must match or the two
		// disagree about one byte.
		expect(rejectImage(file('image/png', MAX_IMAGE_BYTES))).toBeNull();
	});

	it('treats nothing-chosen and an empty file the same way', () => {
		expect(rejectImage(null)?.reason).toBe('empty');
		expect(rejectImage(undefined)?.reason).toBe('empty');
		expect(rejectImage(file('image/png', 0))?.reason).toBe('empty');
	});
});

describe('formatMegabytes', () => {
	it('reads as a size a person would recognise', () => {
		expect(formatMegabytes(8 * 1024 * 1024)).toBe('8.0 MB');
		expect(formatMegabytes(1536 * 1024)).toBe('1.5 MB');
	});
});
