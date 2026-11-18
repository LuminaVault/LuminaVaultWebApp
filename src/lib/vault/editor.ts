/**
 * Backlog E5.2: editing notes on the web.
 *
 * Saves go through `PUT /v1/vault/files/{path}`, in place at any depth, with
 * `If-Match: "<sha256>"` of the version the editor started from (E5.1). A new
 * note is created with `POST /v1/vault/files`, which picks its folder. When another device saved in
 * between, the server answers 412 and writes nothing; the editor then asks
 * whether to keep this version or load the other one.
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
	try {
		const response = await api.request<VaultUploadResponse | undefined>(
			parityEndpoints.vault.replace(file.path, { note: true, processed: true }),
			{ method: 'PUT', rawBody: text, headers }
		);
		return { sha256: response?.sha256 ?? (await sha256Hex(text)) };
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
	const response = await api.request<VaultUploadResponse | undefined>(
		parityEndpoints.vault.upload(path, undefined, { note: true, processed: true }),
		{
			method: 'POST',
			rawBody: text,
			headers: { 'Content-Type': 'text/markdown', 'If-None-Match': '*' }
		}
	);
	return { sha256: response?.sha256 ?? (await sha256Hex(text)) };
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
