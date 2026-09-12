/**
 * Quick capture — getting a thought or a link into the vault from anywhere in
 * the app, in one gesture.
 *
 * iOS has a global capture button with four modes; the two that matter most
 * are the ones that need no file picker, and they take two different routes
 * into the backend:
 *
 *  - **A note** is a raw upload to `POST /v1/vault/files`, the same endpoint
 *    the iOS Capture tab uses. `space_id` is what lets a first-tap capture land
 *    directly in a Space without a follow-up move call.
 *  - **A link** is an ingestion, because the server has to go and fetch the
 *    page. That is `POST /v1/ingestions` with a `url` item — exactly what
 *    `/import` already does for pasted URLs.
 *
 * Files deliberately hand off to `/import` rather than being reimplemented
 * here: that page already does resumable chunked upload with progress, and
 * duplicating it would mean two upload paths that can drift apart.
 */

import { parityEndpoints } from '$lib/parity/endpoints';
import { session } from '$lib/stores/session.svelte';

export type CaptureResult = { path: string };

/**
 * Where a captured note lands.
 *
 * Date-first so a vault listing sorts chronologically, with a slug from the
 * first line so the filename says something. The slug is bounded because a
 * path segment has a length limit and a pasted wall of text would otherwise
 * become the filename.
 */
export function notePath(text: string, now: Date = new Date()): string {
	const stamp = now.toISOString().slice(0, 19).replace(/[:T]/g, '-');
	const firstLine = text.trim().split('\n', 1)[0] ?? '';
	const slug = firstLine
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 48)
		.replace(/-+$/g, '');
	return slug ? `inbox/${stamp}-${slug}.md` : `inbox/${stamp}.md`;
}

/** A note goes straight into the vault as markdown. */
export async function captureNote(text: string, spaceID?: string | null): Promise<CaptureResult> {
	const trimmed = text.trim();
	if (!trimmed) throw new Error('Nothing to capture.');

	const path = notePath(trimmed);
	await session.api.request(parityEndpoints.vault.upload(path, spaceID || undefined), {
		method: 'POST',
		rawBody: trimmed,
		headers: { 'Content-Type': 'application/octet-stream' },
		// The endpoint takes an idempotency key, and a double-tap on a slow
		// connection is exactly the case it exists for.
		idempotencyKey: crypto.randomUUID()
	});

	return { path };
}

/** A link is handed to the ingestion pipeline, which fetches and processes it. */
export async function captureLink(url: string, spaceID?: string | null): Promise<void> {
	const trimmed = url.trim();
	if (!isProbablyUrl(trimmed)) throw new Error('That does not look like a link.');

	await session.api.request(parityEndpoints.ingestions.create(), {
		method: 'POST',
		body: {
			spaceID: spaceID || undefined,
			items: [{ kind: 'url', url: trimmed }]
		}
	});
}

/**
 * Deliberately permissive: the server is the authority on what it can fetch,
 * and this only exists to catch the obvious case of someone typing a note into
 * the link field. It rejects non-http schemes so a `javascript:` or `file:`
 * string is never sent onward.
 */
export function isProbablyUrl(value: string): boolean {
	try {
		const parsed = new URL(value);
		return parsed.protocol === 'http:' || parsed.protocol === 'https:';
	} catch {
		return false;
	}
}
