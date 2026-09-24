/**
 * Searching memories with a picture.
 *
 * `POST /v1/vision/search` takes the raw image bytes and returns the memories
 * nearest it. There is no OCR step on either side: the server embeds the image
 * into the same vector space `memories.embedding` uses, so the picture is
 * compared directly rather than being turned into text first.
 *
 * The guards here mirror the server's exactly. Failing locally costs one file
 * read; failing at the server costs an upload of up to 8 MB before the answer
 * comes back as a 415 or 413.
 */

import { parityEndpoints } from '#lib/parity/endpoints.js';
import { session } from '#lib/stores/session.svelte.js';
import type { components } from '#lib/types/generated/api.js';

export type VisionSearchResponse = components['schemas']['VisionSearchResponse'];
export type VisionSearchHit = components['schemas']['VisionSearchHit'];

/** The server's allowlist, verbatim. */
export const ACCEPTED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/heic'];

/** The server's cap, verbatim. */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export type Rejection = { reason: 'type' | 'size' | 'empty'; message: string };

/**
 * Why this file cannot be searched with, or null when it can.
 *
 * Returns a message rather than a boolean because "that did not work" is not
 * an answer anyone can act on — the two failures have different fixes.
 */
export function rejectImage(file: File | null | undefined): Rejection | null {
	if (!file || file.size === 0) {
		return { reason: 'empty', message: 'Choose an image to search with.' };
	}
	// A file's `type` can be empty when the OS cannot infer it, and the server
	// gates on the header, so an unknown type is a rejection rather than a
	// guess.
	if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
		return {
			reason: 'type',
			message: `That file is ${file.type || 'of an unknown type'}. Use a PNG, JPEG, WebP or HEIC image.`
		};
	}
	if (file.size > MAX_IMAGE_BYTES) {
		return {
			reason: 'size',
			message: `That image is ${formatMegabytes(file.size)}. The limit is ${formatMegabytes(MAX_IMAGE_BYTES)}.`
		};
	}
	return null;
}

export function formatMegabytes(bytes: number): string {
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Closest first; the server already orders by distance. */
export async function searchByImage(file: File, limit?: number): Promise<VisionSearchResponse> {
	const rejection = rejectImage(file);
	if (rejection) throw new Error(rejection.message);

	return session.api.request<VisionSearchResponse>(parityEndpoints.vision.search(limit), {
		method: 'POST',
		rawBody: file,
		// The body is the image, so the type has to be declared here — the
		// server reads it off the header to pick a provider path.
		headers: { 'Content-Type': file.type }
	});
}
