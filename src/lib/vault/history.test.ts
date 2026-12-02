import { describe, expect, it, vi } from 'vitest';
import { APIError } from '#lib/api/errors.js';
import { NoteConflictError, sha256Hex } from './editor';
import {
	diffCounts,
	diffLines,
	loadHistory,
	MAX_DIFF_CELLS,
	reasonLabel,
	restoreVersion
} from './history';

describe('version history helpers', () => {
	it('asks for the history of one path', async () => {
		const request = vi.fn(async () => ({ versions: [{ sha: 'a' }] }));
		const versions = await loadHistory({ request } as never, 'inbox/My note.md');
		expect(versions).toEqual([{ sha: 'a' }]);
		expect(request).toHaveBeenCalledWith('/v1/vault/history?path=inbox%2FMy%20note.md');
	});

	it('restores with If-Match of the text on screen, and maps 412 to a conflict', async () => {
		type Options = { method: string; headers: Record<string, string> };
		const ok = vi.fn<(path: string, options: Options) => Promise<object>>(async () => ({
			path: 'inbox/a.md'
		}));
		await restoreVersion({ request: ok } as never, 'abc', 'inbox/a.md', 'now');
		const [url, options] = ok.mock.calls[0];
		expect(url).toBe('/v1/vault/versions/abc/restore?path=inbox%2Fa.md');
		expect(options.method).toBe('POST');
		expect(options.headers['If-Match']).toBe(`"${await sha256Hex('now')}"`);

		await restoreVersion({ request: ok } as never, 'abc', 'inbox/a.md', null);
		expect(ok.mock.calls[1][1].headers['If-Match']).toBeUndefined();

		const conflict = vi.fn(async () => {
			throw APIError.httpError(412, new Uint8Array());
		});
		await expect(
			restoreVersion({ request: conflict } as never, 'abc', 'inbox/a.md', 'now')
		).rejects.toBeInstanceOf(NoteConflictError);
	});

	it('labels reasons for people', () => {
		expect(reasonLabel({ reason: 'upload', deleted: false })).toBe('Saved');
		expect(reasonLabel({ reason: 'sweep', deleted: false })).toBe('Saved');
		expect(reasonLabel({ reason: 'restore', deleted: false })).toBe('Restored');
		expect(reasonLabel({ reason: 'upload', deleted: true })).toBe('Deleted');
		expect(reasonLabel({ reason: 'something-new', deleted: false })).toBe('Saved');
	});
});

describe('diffLines', () => {
	it('marks added and removed lines around shared ones', () => {
		const lines = diffLines('a\nb\nc\nd', 'a\nB\nc\nd\ne');
		expect(lines).toEqual([
			{ kind: 'same', text: 'a' },
			{ kind: 'removed', text: 'b' },
			{ kind: 'added', text: 'B' },
			{ kind: 'same', text: 'c' },
			{ kind: 'same', text: 'd' },
			{ kind: 'added', text: 'e' }
		]);
		expect(diffCounts(lines!)).toEqual({ added: 2, removed: 1 });
	});

	it('is all same for identical text', () => {
		const lines = diffLines('x\ny', 'x\ny')!;
		expect(lines.every((l) => l.kind === 'same')).toBe(true);
		expect(lines).toHaveLength(2);
	});

	it('handles empty sides', () => {
		expect(diffCounts(diffLines('', 'a\nb')!)).toEqual({ added: 2, removed: 1 });
		expect(diffCounts(diffLines('a', '')!)).toEqual({ added: 1, removed: 1 });
	});

	it('gives up on huge rewrites instead of freezing', () => {
		const side = Math.ceil(Math.sqrt(MAX_DIFF_CELLS)) + 1;
		const a = Array.from({ length: side }, (_, i) => `a${i}`).join('\n');
		const b = Array.from({ length: side }, (_, i) => `b${i}`).join('\n');
		expect(diffLines(a, b)).toBeNull();
	});

	it('still diffs a long note with a small edit', () => {
		const base = Array.from({ length: 50_000 }, (_, i) => `line ${i}`);
		const edited = [...base];
		edited[25_000] = 'changed';
		const lines = diffLines(base.join('\n'), edited.join('\n'))!;
		expect(diffCounts(lines)).toEqual({ added: 1, removed: 1 });
	});
});
