import { describe, expect, it, vi } from 'vitest';
import { APIError } from '#lib/api/errors.js';
import {
	canEditOnWeb,
	createNote,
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

	it('edits any markdown note, at any depth', () => {
		expect(canEditOnWeb({ ...md, path: 'inbox/a.md' })).toBe(true);
		expect(canEditOnWeb({ ...md, path: 'work/a.md' })).toBe(true);
		// Saves are written in place, so imported vault folders are editable.
		expect(canEditOnWeb({ ...md, path: 'lore/people/ada.md' })).toBe(true);
		expect(canEditOnWeb({ contentType: 'text/plain', path: 'lore/a.markdown' })).toBe(true);
		expect(canEditOnWeb({ contentType: 'image/png', path: 'inbox/a.png' })).toBe(false);
	});

	it('renames within the folder', () => {
		expect(renamedPath('inbox/old.md', 'Weekly sync!')).toBe('inbox/Weekly-sync.md');
		expect(renamedPath('work/a.md', 'b.md')).toBe('work/b.md');
		expect(renamedPath('work/a.md', 'a')).toBeNull();
		expect(renamedPath('work/a.md', '  ??  ')).toBeNull();
		expect(editableName('inbox/Weekly-sync.md')).toBe('Weekly-sync');
	});

	it('saves in place with PUT, If-Match and the note flags', async () => {
		const request = vi.fn(async () => ({
			path: 'lore/people/ada lovelace.md',
			size: 2,
			contentType: 'text/markdown',
			sha256: 'new'
		}));
		const result = await saveNote(
			{ request } as never,
			{ path: 'lore/people/ada lovelace.md' },
			'hi',
			'old'
		);
		expect(result.sha256).toBe('new');
		// "/" stays a separator; each segment is escaped.
		expect(request).toHaveBeenCalledWith(
			'/v1/vault/files/lore/people/ada%20lovelace.md?processed=true&note=true',
			{
				method: 'PUT',
				rawBody: 'hi',
				headers: { 'Content-Type': 'text/markdown', 'If-Match': '"old"' }
			}
		);
	});

	it('creates a new note with upload, never over an existing one', async () => {
		const request = vi.fn(async () => undefined);
		await createNote({ request } as never, 'inbox/Untitled-1.md', '# Untitled\n');
		expect(request).toHaveBeenCalledWith(
			'/v1/vault/files?path=inbox%2FUntitled-1.md&processed=true&note=true',
			{
				method: 'POST',
				rawBody: '# Untitled\n',
				headers: { 'Content-Type': 'text/markdown', 'If-None-Match': '*' }
			}
		);
	});

	it('skips If-Match when overwriting, and turns 412 into a conflict', async () => {
		type Options = { headers: Record<string, string> };
		const ok = vi.fn<(path: string, options: Options) => Promise<undefined>>(async () => undefined);
		await saveNote({ request: ok } as never, { path: 'inbox/a.md' }, 'x', null);
		const headers = ok.mock.calls[0][1].headers;
		expect(headers['Content-Type']).toBe('text/markdown');
		expect(headers['If-Match']).toBeUndefined();

		const conflict = vi.fn(async () => {
			throw APIError.httpError(412, new Uint8Array());
		});
		await expect(
			saveNote({ request: conflict } as never, { path: 'inbox/a.md' }, 'x', 'old')
		).rejects.toBeInstanceOf(NoteConflictError);
	});
});
