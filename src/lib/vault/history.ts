/**
 * Backlog E4.4: a note's version history on the web.
 *
 * The server keeps a git history per vault (E4.3): `GET /v1/vault/history`
 * lists the versions of one file, `GET /v1/vault/versions/:sha` returns its
 * bytes at that version, and `POST …/restore` writes them back as a new
 * version. Diffs are computed here, not on the server.
 */
import type { ApiClient } from '#lib/api/client.js';
import { isAPIError } from '#lib/api/errors.js';
import { parityEndpoints } from '#lib/parity/endpoints.js';
import type { VaultFile, VaultHistory, VaultHistoryVersion } from '#lib/parity/types.js';
import { NoteConflictError, sha256Hex } from '#lib/vault/editor.js';

type Api = Pick<ApiClient, 'request' | 'requestText'>;

export async function loadHistory(api: Api, path: string): Promise<VaultHistoryVersion[]> {
	const out = await api.request<VaultHistory>(parityEndpoints.vault.history(path));
	return out.versions ?? [];
}

export function loadVersionText(api: Api, sha: string, path: string): Promise<string> {
	return api.requestText(parityEndpoints.vault.version(sha, path));
}

/**
 * Restores `path` to `sha`. `currentText` is what the reader shows: its hash
 * goes in If-Match, so a restore never silently replaces an edit made
 * elsewhere since the note was opened.
 */
export async function restoreVersion(
	api: Api,
	sha: string,
	path: string,
	currentText: string | null
): Promise<VaultFile> {
	const headers: Record<string, string> = {};
	if (currentText !== null) headers['If-Match'] = `"${await sha256Hex(currentText)}"`;
	try {
		return await api.request<VaultFile>(parityEndpoints.vault.versionRestore(sha, path), {
			method: 'POST',
			headers
		});
	} catch (err) {
		if (isAPIError(err) && err.kind === 'httpError' && err.statusCode === 412) {
			throw new NoteConflictError();
		}
		throw err;
	}
}

const REASONS: Record<string, string> = {
	upload: 'Saved',
	move: 'Moved or renamed',
	delete: 'Deleted',
	restore: 'Restored',
	import: 'Imported',
	todo: 'Task updated',
	capture: 'Captured',
	memo: 'Memo',
	skill: 'Written by a skill',
	soul: 'Personality updated',
	pull: 'Synced from GitHub',
	sweep: 'Saved',
	mixed: 'Saved',
	init: 'History started'
};

/** What a version's reason means to a reader. */
export function reasonLabel(version: Pick<VaultHistoryVersion, 'reason' | 'deleted'>): string {
	if (version.deleted) return 'Deleted';
	return REASONS[version.reason] ?? 'Saved';
}

export type DiffLine = { kind: 'same' | 'added' | 'removed'; text: string };

/** Above this many line pairs the diff is skipped rather than freezing the tab. */
export const MAX_DIFF_CELLS = 4_000_000;

/**
 * A line diff from `before` to `after` (longest common subsequence). Returns
 * null when the files are too large to compare in the browser.
 */
export function diffLines(before: string, after: string): DiffLine[] | null {
	const a = before.split('\n');
	const b = after.split('\n');
	// Trim the shared head and tail first: most edits touch a few lines.
	let head = 0;
	while (head < a.length && head < b.length && a[head] === b[head]) head++;
	let tail = 0;
	while (
		tail < a.length - head &&
		tail < b.length - head &&
		a[a.length - 1 - tail] === b[b.length - 1 - tail]
	)
		tail++;
	const midA = a.slice(head, a.length - tail);
	const midB = b.slice(head, b.length - tail);
	const n = midA.length;
	const m = midB.length;
	if (n * m > MAX_DIFF_CELLS) return null;

	// lcs[i][j] = LCS length of midA[i:] and midB[j:], in one flat array.
	const width = m + 1;
	const lcs = new Uint32Array((n + 1) * width);
	for (let i = n - 1; i >= 0; i--) {
		for (let j = m - 1; j >= 0; j--) {
			lcs[i * width + j] =
				midA[i] === midB[j]
					? lcs[(i + 1) * width + j + 1] + 1
					: Math.max(lcs[(i + 1) * width + j], lcs[i * width + j + 1]);
		}
	}

	const out: DiffLine[] = a.slice(0, head).map((text) => ({ kind: 'same', text }));
	let i = 0;
	let j = 0;
	while (i < n && j < m) {
		if (midA[i] === midB[j]) {
			out.push({ kind: 'same', text: midA[i] });
			i++;
			j++;
		} else if (lcs[(i + 1) * width + j] >= lcs[i * width + j + 1]) {
			out.push({ kind: 'removed', text: midA[i++] });
		} else {
			out.push({ kind: 'added', text: midB[j++] });
		}
	}
	while (i < n) out.push({ kind: 'removed', text: midA[i++] });
	while (j < m) out.push({ kind: 'added', text: midB[j++] });
	for (const text of a.slice(a.length - tail)) out.push({ kind: 'same', text });
	return out;
}

export function diffCounts(lines: DiffLine[]): { added: number; removed: number } {
	let added = 0;
	let removed = 0;
	for (const line of lines) {
		if (line.kind === 'added') added++;
		else if (line.kind === 'removed') removed++;
	}
	return { added, removed };
}
