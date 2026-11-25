/**
 * Backlog E5.2: editing notes on the web.
 *
 * Saves go through `PUT /v1/vault/files/{path}`, in place at any depth, with
 * `If-Match: "<sha256>"` of the version the editor started from (E5.1). A new
 * note is created with `POST /v1/vault/files`, which picks its folder. When another device saved in
 * between, the server answers 412 and writes nothing; the editor then shows
 * the other version against this one, to keep, take or merge by hand, and
 * saves the result with `If-Match` of the version it was merged against.
 */
import type { ApiClient } from '#lib/api/client.js';
import { isAPIError } from '#lib/api/errors.js';
import { parityEndpoints } from '#lib/parity/endpoints.js';
import type { VaultFile, VaultUploadResponse } from '#lib/parity/types.js';

type Api = Pick<ApiClient, 'request'>;

/** How long typing must pause before an autosave. */
export const AUTOSAVE_DELAY_MS = 1500;

export class NoteConflictError extends Error {
	constructor() {
		super('This note changed somewhere else since you opened it.');
		this.name = 'NoteConflictError';
	}
}

/** Lowercase hex sha256 of the UTF-8 bytes, the form the server compares. */
export async function sha256Hex(text: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function isMarkdownFile(file: Pick<VaultFile, 'path' | 'contentType'>): boolean {
	return file.contentType.includes('markdown') || /\.(md|markdown)$/i.test(file.path);
}

/**
 * Any markdown note can be edited: saves are written in place, so a note deep
 * in an imported vault (`<space>/lore/people/ada.md`) is saved where it is.
 */
export function canEditOnWeb(file: Pick<VaultFile, 'path' | 'contentType'>): boolean {
	return isMarkdownFile(file);
}

export interface SaveResult {
	sha256: string;
}

/**
 * The bytes sent for `text`. The server refuses a write with no bytes at all
 * (400 "empty body"), so a note whose text was all deleted could never be
 * saved, and the editor would sit on "Not saved" for good. An emptied note is
 * stored as a single newline instead: it reads and renders as empty. The hash
 * for the next `If-Match` is of these bytes, not of the editor's text.
 */
export function savedBody(text: string): string {
	return text === '' ? '\n' : text;
}

/**
 * Saves `text` over `file`. `baseSha` is the version the edit started from;
 * null skips the check ("keep mine" after a conflict).
 */
export async function saveNote(
	api: Api,
	file: Pick<VaultFile, 'path'>,
	text: string,
	baseSha: string | null
): Promise<SaveResult> {
	const headers: Record<string, string> = { 'Content-Type': 'text/markdown' };
	if (baseSha) headers['If-Match'] = `"${baseSha}"`;
	const body = savedBody(text);
	try {
		const response = await api.request<VaultUploadResponse | undefined>(
			parityEndpoints.vault.replace(file.path, { note: true, processed: true }),
			{ method: 'PUT', rawBody: body, headers }
		);
		return { sha256: response?.sha256 ?? (await sha256Hex(body)) };
	} catch (err) {
		if (isAPIError(err) && err.kind === 'httpError' && err.statusCode === 412) {
			throw new NoteConflictError();
		}
		throw err;
	}
}

/**
 * A new note at `path` in the inbox. Upload picks the folder and refuses to
 * replace a note that already has the name (`If-None-Match: *`).
 */
export async function createNote(api: Api, path: string, text: string): Promise<SaveResult> {
	const body = savedBody(text);
	const response = await api.request<VaultUploadResponse | undefined>(
		parityEndpoints.vault.upload(path, undefined, { note: true, processed: true }),
		{
			method: 'POST',
			rawBody: body,
			headers: { 'Content-Type': 'text/markdown', 'If-None-Match': '*' }
		}
	);
	return { sha256: response?.sha256 ?? (await sha256Hex(body)) };
}

export interface ServerVersion {
	text: string;
	/** Of the bytes as served: the `If-Match` for a save over this version. */
	sha256: string;
}

/**
 * The note as it is on the server now, for the merge view. The read answers
 * with the bytes and no ETag, so the hash is taken here; a note is UTF-8
 * text, which survives the round trip.
 */
export async function loadServerVersion(
	api: Pick<ApiClient, 'requestText'>,
	file: Pick<VaultFile, 'path'>
): Promise<ServerVersion> {
	const text = await api.requestText(parityEndpoints.vault.file(file.path));
	return { text, sha256: await sha256Hex(text) };
}

/**
 * Where an unresolved version is kept when the editor closes mid-conflict:
 * `lore/people/ada.md` → `inbox/ada-conflict-20261119-181500.md`. Upload
 * files a new note by its base name, so the folder is always the inbox.
 *
 * The name is cut down to ASCII letters, digits, ".", "_" and "-"
 * (`Café notes.md` → `Cafe-notes-conflict-…`). The copy is the last place the
 * text can go, so its name must be one every route takes: the server reads
 * the path in a file's URL undecoded and answers 400 to any "%", which is
 * what an accent or a space becomes there. A copy named `café-…` could be
 * made (upload takes its path from the query) and then not opened or edited.
 */
export function conflictCopyPath(path: string, now: Date): string {
	const stamp = now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
	const name = editableName(path)
		.normalize('NFKD')
		.replace(/\p{M}+/gu, '')
		.replace(/[^A-Za-z0-9._-]+/g, '-')
		.replace(/-{2,}/g, '-')
		.replace(/^[-.]+|[-.]+$/g, '');
	return `inbox/${name || 'note'}-conflict-${stamp}.md`;
}

/**
 * Saves `text` as a new note beside the inbox, never over anything. For the
 * one case where the editor goes away with a conflict still open: the text
 * typed here must not be lost, and must not replace the other version unseen.
 */
export async function keepConflictCopy(
	api: Api,
	file: Pick<VaultFile, 'path'>,
	text: string,
	now = new Date()
): Promise<string> {
	const path = conflictCopyPath(file.path, now);
	await createNote(api, path, text);
	return path;
}

/** `inbox/old-name.md` + "New name" → `inbox/New-name.md`. Null if unchanged or empty. */
export function renamedPath(path: string, name: string): string | null {
	const slash = path.lastIndexOf('/');
	const folder = slash >= 0 ? path.slice(0, slash + 1) : '';
	const ext = /\.(md|markdown)$/i.exec(path)?.[0] ?? '.md';
	const base = name
		.trim()
		.replace(/\.(md|markdown)$/i, '')
		.replace(/[^\p{L}\p{M}\p{N}._-]+/gu, '-')
		.replace(/-{2,}/g, '-')
		.replace(/^[-.]+|[-.]+$/g, '');
	if (!base) return null;
	const next = `${folder}${base}${ext}`;
	return next === path ? null : next;
}

/** The editable name shown for a path: `inbox/Weekly-sync.md` → `Weekly-sync`. */
export function editableName(path: string): string {
	return (path.split('/').pop() ?? path).replace(/\.(md|markdown)$/i, '');
}
