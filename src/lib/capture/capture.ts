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
 *  - **A link** goes to `POST /v1/capture/safari`, which is what iOS uses. The
 *    server writes a placeholder note, answers 202 with the real vault path,
 *    and enriches the file afterwards. Getting the path back synchronously is
 *    the whole reason to prefer it over `POST /v1/ingestions`, which answers
 *    with a batch id and no path — with the path, an optimistic feed row can
 *    be reconciled against the real one by identity instead of by guesswork.
 *
 * Large or batched files still hand off to `/import`: that page does resumable
 * chunked upload with progress, and duplicating it would mean two upload paths
 * that can drift apart. `captureFile` here is the one-file case only.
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

/**
 * The capture sheet's link path, still on the ingestion pipeline.
 *
 * Kept while the sheet and the home composer take different routes: migrating
 * the sheet is a deliberate change with its own test churn, not a side effect
 * of adding the composer. New callers want `captureSafariLink`.
 */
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
 * The 202 body. Declared here rather than taken from
 * `components['schemas']['CaptureSafariResponse']` because the generated type
 * is wrong: the spec says `{vaultFileId, enrichmentStatus}` and the server
 * returns `{id, path, status}` (`LuminaVaultServer/Sources/App/Capture/
 * CaptureController.swift:28-32`). Delete this once the spec is corrected.
 */
export interface CapturedLink {
	id: string;
	/** The real vault path, already allocated. Enrichment rewrites the file. */
	path: string;
	status: string;
}

/**
 * A link is captured, not ingested: the server files it immediately and fetches
 * the page on its own time.
 *
 * `space_id` is snake_case on purpose. The server decodes with no
 * `convertFromSnakeCase` and `CaptureSafariRequest` maps the field explicitly,
 * so `spaceId` — which is what the generated spec claims — decodes as nil and
 * the link silently lands unfiled. That exact bug has already shipped once.
 */
export async function captureSafariLink(
	url: string,
	note?: string | null,
	spaceID?: string | null
): Promise<CapturedLink> {
	const trimmed = url.trim();
	if (!isProbablyUrl(trimmed)) throw new Error('That does not look like a link.');

	return await session.api.request<CapturedLink>(parityEndpoints.capture.safari(), {
		method: 'POST',
		body: {
			url: trimmed,
			notes: note?.trim() || undefined,
			space_id: spaceID || undefined
		},
		idempotencyKey: crypto.randomUUID()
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

/**
 * One field, two outcomes: a pasted link becomes a link, anything else becomes
 * a note.
 *
 * Strict on purpose. "check out https://x.com/foo, it's great" is a thought
 * *about* a link, and filing it as a bare bookmark would throw the thought
 * away. Only a field holding nothing but a URL is treated as a link; the
 * moment there is other text, the whole thing is a note that happens to
 * contain a URL.
 */
export function detectSoleUrl(text: string): string | null {
	const tokens = text.trim().split(/\s+/).filter(Boolean);
	if (tokens.length !== 1) return null;
	return isProbablyUrl(tokens[0]) ? tokens[0] : null;
}

/**
 * What the vault accepts, keyed by extension, mirroring `allowedExtensions` in
 * `LuminaVaultServer/Sources/App/Vault/VaultController.swift`.
 *
 * The value is the content type to send. The server checks the header against
 * the path's extension and 400s on a mismatch, and browsers are unreliable
 * here — `File.type` is routinely empty for `.heic` and varies for `.m4a` — so
 * the extension decides the header rather than the other way round.
 */
export const CAPTURE_CONTENT_TYPES: Readonly<Record<string, string>> = {
	md: 'text/markdown',
	markdown: 'text/markdown',
	txt: 'text/plain',
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	webp: 'image/webp',
	gif: 'image/gif',
	heic: 'image/heic',
	heif: 'image/heif',
	pdf: 'application/pdf',
	mp3: 'audio/mpeg',
	m4a: 'audio/mp4',
	aac: 'audio/aac',
	wav: 'audio/wav',
	flac: 'audio/flac',
	mp4: 'video/mp4',
	mov: 'video/quicktime',
	webm: 'video/webm'
};

export const CAPTURE_FILE_EXTENSIONS: readonly string[] = Object.keys(CAPTURE_CONTENT_TYPES);

/** The extension, lowercased, or `null` for a name that has none. */
export function fileExtension(name: string): string | null {
	const dot = name.lastIndexOf('.');
	if (dot <= 0 || dot === name.length - 1) return null;
	return name.slice(dot + 1).toLowerCase();
}

/**
 * Where a captured file lands. Same date-first shape as `notePath`, so notes
 * and files interleave chronologically in a listing instead of clustering by
 * kind.
 */
export function filePath(name: string, now: Date = new Date()): string {
	const stamp = now.toISOString().slice(0, 19).replace(/[:T]/g, '-');
	const ext = fileExtension(name);
	const base = ext ? name.slice(0, name.length - ext.length - 1) : name;
	const slug = base
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 48)
		.replace(/-+$/g, '');
	const stem = slug ? `${stamp}-${slug}` : stamp;
	return ext ? `inbox/${stem}.${ext}` : `inbox/${stem}`;
}

/**
 * A single file straight into the vault as bytes.
 *
 * This stores the file and nothing more — no OCR, no transcript, no memory
 * row — so it is findable in the vault but not yet groundable in chat. That is
 * the honest trade for a one-gesture capture; `/import` is the path that runs
 * the full pipeline.
 *
 * Unsupported types are refused here rather than at the server, so the user
 * gets a sentence instead of a 400.
 */
export async function captureFile(file: File, spaceID?: string | null): Promise<CaptureResult> {
	const ext = fileExtension(file.name);
	const contentType = ext ? CAPTURE_CONTENT_TYPES[ext] : undefined;
	if (!ext || !contentType) {
		throw new Error(`The vault does not take ${ext ? `.${ext}` : 'that'} files.`);
	}

	const path = filePath(file.name);
	await session.api.request(parityEndpoints.vault.upload(path, spaceID || undefined), {
		method: 'POST',
		rawBody: file,
		headers: { 'Content-Type': contentType },
		idempotencyKey: crypto.randomUUID()
	});

	return { path };
}

/** What a completed capture tells the feed, so it can show the row at once. */
export interface SavedCapture {
	path: string;
	kind: 'note' | 'link' | 'file';
	/** The row's title until the server has a better one. */
	title: string;
	/** A link is a placeholder on the server until enrichment rewrites it. */
	enriching: boolean;
}
