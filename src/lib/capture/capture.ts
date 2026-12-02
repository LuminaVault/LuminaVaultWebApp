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
 *  - **A link** goes to `POST /v1/capture/safari`, the same endpoint iOS uses.
 *    The server writes a placeholder note, answers 202 with the real vault
 *    path, and enriches the file afterwards. Getting the path back
 *    synchronously is the whole reason to prefer it over `POST /v1/ingestions`,
 *    which answers with a batch id and no path — with the path, an optimistic
 *    feed row can be reconciled against the real one by identity instead of by
 *    guesswork.
 *
 * Large or batched files still hand off to `/import`: that page does resumable
 * chunked upload with progress, and duplicating it would mean two upload paths
 * that can drift apart. `captureFile` here is the one-file case only.
 */

import { isAPIError } from '#lib/api/errors.js';
import { ingestFile } from '#lib/ingest/ingest.js';
import { peekGuidedStartSnapshot } from '#lib/onboarding/guided-start.svelte.js';
import type { GuidedStartSnapshot } from '#lib/onboarding/guided-start-reducer.js';
import { parityEndpoints } from '#lib/parity/endpoints.js';
import type { CapturedLink } from '#lib/parity/types.js';
import { session } from '#lib/stores/session.svelte.js';
import type { components } from '#lib/types/generated/api.js';
import { clampName, MAX_SEGMENT_BYTES, utf8Length, vaultNameStem } from '#lib/vault/names.js';

type VaultUploadResponse = components['schemas']['VaultUploadResponse'];
type MemoryRelatedResponse = components['schemas']['MemoryRelatedResponse'];

/**
 * `memoryId` is the recall memory the server wrote for a note, when it wrote
 * one. It is absent when the memory write failed server-side (the file is
 * still saved) and on any server that predates the field.
 */
export type CaptureResult = { path: string; memoryId?: string };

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
	const opening = text.trim().split('\n', 1)[0] ?? '';
	const slug = opening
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
	// `note` makes the server write the note's memory in the same call, so it
	// can say what the note connects to straight away. `processed` (what iOS
	// also sends) only once onboarding's Sync & Learn step has latched — see
	// `markNoteProcessed`.
	const processed = markNoteProcessed(peekGuidedStartSnapshot(session.activeVaultId));
	const response = await session.api.request<VaultUploadResponse | undefined>(
		parityEndpoints.vault.upload(path, spaceID || undefined, { note: true, processed }),
		{
			method: 'POST',
			rawBody: trimmed,
			headers: { 'Content-Type': 'application/octet-stream' },
			// The endpoint takes an idempotency key, and a double-tap on a slow
			// connection is exactly the case it exists for.
			idempotencyKey: crypto.randomUUID()
		}
	);

	return withMemoryId({ path }, response);
}

/**
 * Whether a note upload may say `processed=true`.
 *
 * The server writes a note's memory inline, so iOS marks it processed and
 * Sync & Learn skips the file. During onboarding that would be wrong: step 2
 * ("Sync & Learn") refuses to start when nothing is pending
 * (`LuminaVaultShared/docs/guided-start.md`), and a new web user's first
 * saves are usually notes. So the flag follows the server's
 * `firstKBCompileCompleted` latch — only `true` counts. Unknown (not loaded
 * yet, or no store for this vault) and `false` both leave the note pending.
 * This reads the latch; it never writes one.
 */
export function markNoteProcessed(
	snapshot: Pick<GuidedStartSnapshot, 'firstKBCompileCompleted'> | null | undefined
): boolean {
	return snapshot?.firstKBCompileCompleted === true;
}

function withMemoryId<T extends object>(
	result: T,
	response: VaultUploadResponse | undefined | null
): T & { memoryId?: string } {
	return response?.memoryId ? { ...result, memoryId: response.memoryId } : result;
}

/**
 * How many memories a fresh save sits close to — "Connects to N". Zero on
 * any failure: this is a garnish on a save that already worked, and an error
 * here must never read as the save having failed.
 */
export async function relatedCount(memoryId: string, limit = 5): Promise<number> {
	try {
		const response = await session.api.request<MemoryRelatedResponse>(
			parityEndpoints.memories.related(memoryId, limit)
		);
		return response.items?.length ?? 0;
	} catch {
		return 0;
	}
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

	return session.api.request<CapturedLink>(parityEndpoints.capture.safari(), {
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

/** The host is all we can honestly show before the server has fetched the page. */
export function hostOf(url: string): string {
	try {
		return new URL(url).hostname.replace(/^www\./, '');
	} catch {
		return url;
	}
}

/** A note's first line — its title until the server has a better one. */
export function firstLine(value: string): string {
	return value.trim().split('\n', 1)[0] ?? '';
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

/** What a captured file became. `path` is known only for a raw upload. */
export interface CapturedFile {
	/** True when the file went through ingestion and Hermes will read it. */
	enriched: boolean;
	path?: string;
	/** Only when the server reports one; a plain file upload does not. */
	memoryId?: string;
}

/**
 * A single file into the vault.
 *
 * Prefers ingestion, which stores the file *and* has Hermes read it, so a
 * photo of a whiteboard or a PDF becomes searchable text that chat can ground
 * on. The vault row is written when the upload completes rather than when
 * Hermes finishes, so this is not slower to appear than a raw upload — the
 * understanding arrives afterwards, the file does not.
 *
 * Falls back to a raw upload when ingestion is unavailable: a BYO-Hermes user
 * whose Hermes has no multimodal support cannot ingest, and storing the file
 * without OCR is much better than refusing the capture. The fallback only
 * triggers on the batch-create call, before any bytes have moved, so a file is
 * never half-sent down one path and restarted down the other.
 *
 * Unsupported types are refused here rather than at the server, so the user
 * gets a sentence instead of a 400.
 */
export async function captureFile(file: File, spaceID?: string | null): Promise<CapturedFile> {
	const ext = fileExtension(file.name);
	const contentType = ext ? CAPTURE_CONTENT_TYPES[ext] : undefined;
	if (!ext || !contentType) {
		throw new Error(`The vault does not take ${ext ? `.${ext}` : 'that'} files.`);
	}

	// Markdown and plain text are already text: Hermes ingestion refuses them
	// (`blocked_capability`), and they read best as notes the editor can open.
	if (isTextNoteFile(file.name)) {
		const note = await importTextNote(file, spaceID);
		return {
			enriched: false,
			path: note.path,
			...(note.memoryId ? { memoryId: note.memoryId } : {})
		};
	}

	try {
		await ingestFile(session.api, file, spaceID);
		return { enriched: true };
	} catch (cause) {
		if (!isIngestionUnavailable(cause)) throw cause;
	}

	const raw = await uploadFileRaw(file, contentType, spaceID);
	return withMemoryId({ enriched: false, path: raw.path }, raw.response);
}

/**
 * Only a refusal to start counts. A network failure mid-upload is a real
 * failure and must surface, not silently downgrade the capture to an
 * unreadable one.
 */
function isIngestionUnavailable(cause: unknown): boolean {
	if (!isAPIError(cause) || cause.kind !== 'httpError') return false;
	return [400, 403, 404, 501].includes(cause.statusCode);
}

/** Bytes only: findable in the vault, but nothing has read it. */
async function uploadFileRaw(
	file: File,
	contentType: string,
	spaceID?: string | null
): Promise<{ path: string; response: VaultUploadResponse | undefined }> {
	const path = filePath(file.name);
	const response = await session.api.request<VaultUploadResponse | undefined>(
		parityEndpoints.vault.upload(path, spaceID || undefined),
		{
			method: 'POST',
			rawBody: file,
			headers: { 'Content-Type': contentType },
			idempotencyKey: crypto.randomUUID()
		}
	);
	return { path, response };
}

/** Extensions imported as notes rather than ingested. */
export const TEXT_NOTE_EXTENSIONS: readonly string[] = ['md', 'markdown', 'txt'];

export function isTextNoteFile(name: string): boolean {
	const ext = fileExtension(name);
	return ext !== null && TEXT_NOTE_EXTENSIONS.includes(ext);
}

/**
 * The vault name for an imported text file: the original name, made legal for
 * the server's `SanitizePath` (letters, marks, numbers, `.`, `_`, `-` and
 * inner spaces per segment; anything else is a 400, not a rewrite; see
 * `vaultNameStem`). Unlike `filePath` there is
 * no timestamp: an import keeps the name the user chose. `attempt` > 1 adds a
 * `-N` suffix for when the name is already taken.
 */
export function importNoteName(name: string, attempt = 1): string {
	const ext = fileExtension(name) ?? 'md';
	const base = name.slice(0, name.length - (fileExtension(name) ? ext.length + 1 : 0));
	const suffix = attempt > 1 ? `-${attempt}.${ext}` : `.${ext}`;
	// Cut by code point, never inside a surrogate pair, to 120 characters and
	// to what keeps the segment within MAX_SEGMENT_BYTES.
	const stem =
		clampName(vaultNameStem(base), MAX_SEGMENT_BYTES - utf8Length(suffix), 120) || 'note';
	return `${stem}${suffix}`;
}

/** What an imported text file became. */
export interface ImportedNote {
	/** The vault path the server wrote, e.g. `inbox/Lore.md` or `<space>/Lore.md`. */
	path: string;
	/** True when the stored name differs from the file's own name. */
	renamed: boolean;
	memoryId?: string;
}

const MAX_NAME_ATTEMPTS = 20;

/**
 * A `.md`/`.markdown`/`.txt` file into the vault as a note: `note=true`, so the
 * server writes its memory, embedding, chunks and wikilinks in the same call,
 * and chat can answer from it without waiting for Sync & Learn. The server
 * keeps only the basename and puts it in the Space's folder (or `inbox`).
 *
 * `If-None-Match: *` makes the write create-only; a 412 means a note already
 * has that name, so the next suffix is tried instead of overwriting it.
 */
export async function importTextNote(file: File, spaceID?: string | null): Promise<ImportedNote> {
	const ext = fileExtension(file.name);
	const contentType = ext ? CAPTURE_CONTENT_TYPES[ext] : undefined;
	if (!ext || !contentType || !isTextNoteFile(file.name)) {
		throw new Error(`${file.name} is not a markdown or text file.`);
	}
	const processed = markNoteProcessed(peekGuidedStartSnapshot(session.activeVaultId));
	for (let attempt = 1; attempt <= MAX_NAME_ATTEMPTS; attempt++) {
		const name = importNoteName(file.name, attempt);
		try {
			const response = await session.api.request<VaultUploadResponse | undefined>(
				parityEndpoints.vault.upload(`inbox/${name}`, spaceID || undefined, {
					note: true,
					processed
				}),
				{
					method: 'POST',
					rawBody: file,
					headers: { 'Content-Type': contentType, 'If-None-Match': '*' },
					idempotencyKey: crypto.randomUUID()
				}
			);
			const path = response?.path ?? `inbox/${name}`;
			return withMemoryId({ path, renamed: name !== file.name }, response);
		} catch (cause) {
			if (isAPIError(cause) && cause.kind === 'httpError' && cause.statusCode === 412) continue;
			throw cause;
		}
	}
	throw new Error(`${file.name}: every name up to -${MAX_NAME_ATTEMPTS} is taken.`);
}

/** What a completed capture tells the feed, so it can show the row at once. */
export interface SavedCapture {
	/**
	 * The vault path, when the client chose it. An ingested file's path is
	 * assigned by the server and not reported back, so this is a local
	 * placeholder for those — see `isPlaceholderPath`.
	 */
	path: string;
	kind: 'note' | 'link' | 'file';
	/** The row's title until the server has a better one. */
	title: string;
	/** A link is a placeholder on the server until enrichment rewrites it. */
	enriching: boolean;
	/** The memory the server wrote for it, when it says so — see `CaptureResult`. */
	memoryId?: string;
}

const PLACEHOLDER_PREFIX = 'pending:';

/** A handle for a row whose real path only the server knows. */
export function placeholderPath(): string {
	return `${PLACEHOLDER_PREFIX}${crypto.randomUUID()}`;
}

/**
 * True for a row that can never be reconciled by path and has to be removed
 * explicitly once the listing has caught up.
 */
export function isPlaceholderPath(path: string): boolean {
	return path.startsWith(PLACEHOLDER_PREFIX);
}
