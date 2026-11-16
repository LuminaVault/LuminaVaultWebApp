import { describe, expect, it, vi } from 'vitest';
import { APIError } from '#lib/api/errors.js';
import {
	canEditOnWeb,
	editableName,
	NoteConflictError,
	renamedPath,
	saveNote,
	sha256Hex
} from './editor';

const md = { contentType: 'text/markdown' };

describe('note editor helpers', () => {
	it('hashes like the server', async () => {
		expect(await sha256Hex('abc')).toBe(
			'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
		);
	});

	it('edits only notes an upload would write back to the same path', () => {
		expect(canEditOnWeb({ ...md, path: 'inbox/a.md', spaceId: undefined })).toBe(true);
		expect(canEditOnWeb({ ...md, path: 'work/a.md', spaceId: 's1' })).toBe(true);
		// Unfiled outside the inbox, or filed in the inbox: a save would land elsewhere.
		expect(canEditOnWeb({ ...md, path: 'notes/a.md', spaceId: undefined })).toBe(false);
		expect(canEditOnWeb({ ...md, path: 'inbox/a.md', spaceId: 's1' })).toBe(false);
		expect(canEditOnWeb({ ...md, path: 'work/deep/a.md', spaceId: 's1' })).toBe(false);
		expect(
			canEditOnWeb({ contentType: 'image/png', path: 'inbox/a.png', spaceId: undefined })
		).toBe(false);
	});

	it('renames within the folder', () => {
		expect(renamedPath('inbox/old.md', 'Weekly sync!')).toBe('inbox/Weekly-sync.md');
		expect(renamedPath('work/a.md', 'b.md')).toBe('work/b.md');
		expect(renamedPath('work/a.md', 'a')).toBeNull();
		expect(renamedPath('work/a.md', '  ??  ')).toBeNull();
		expect(editableName('inbox/Weekly-sync.md')).toBe('Weekly-sync');
	});

	it('saves with If-Match and the note flags', async () => {
		const request = vi.fn(async () => ({
			path: 'work/a.md',
			size: 2,
			contentType: 'text/markdown',
			sha256: 'new'
		}));
		const result = await saveNote(
			{ request } as never,
			{ path: 'work/a.md', spaceId: 's1' },
			'hi',
			'old'
		);
		expect(result.sha256).toBe('new');
		expect(request).toHaveBeenCalledWith(
			'/v1/vault/files?path=work%2Fa.md&space_id=s1&processed=true&note=true',
			{
				method: 'POST',
				rawBody: 'hi',
				headers: { 'Content-Type': 'text/markdown', 'If-Match': '"old"' }
			}
		);
	});

	it('skips If-Match when overwriting, and turns 412 into a conflict', async () => {
		type Options = { headers: Record<string, string> };
		const ok = vi.fn<(path: string, options: Options) => Promise<undefined>>(async () => undefined);
		await saveNote({ request: ok } as never, { path: 'inbox/a.md', spaceId: undefined }, 'x', null);
		const headers = ok.mock.calls[0][1].headers;
		expect(headers['Content-Type']).toBe('text/markdown');
		expect(headers['If-Match']).toBeUndefined();

		const conflict = vi.fn(async () => {
			throw APIError.httpError(412, new Uint8Array());
		});
		await expect(
			saveNote(
				{ request: conflict } as never,
				{ path: 'inbox/a.md', spaceId: undefined },
				'x',
				'old'
			)
		).rejects.toBeInstanceOf(NoteConflictError);
	});
});
