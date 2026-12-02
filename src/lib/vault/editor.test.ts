import { describe, expect, it, vi } from 'vitest';
import { APIError } from '#lib/api/errors.js';
import {
	canEditOnWeb,
	conflictCopyPath,
	createNote,
	editableName,
	keepConflictCopy,
	loadServerVersion,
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
		// Spaces and accents are part of a name; the server takes them.
		expect(renamedPath('inbox/old.md', 'Weekly sync!')).toBe('inbox/Weekly sync.md');
		expect(renamedPath('inbox/old.md', '  My   Note\t2026 ')).toBe('inbox/My Note 2026.md');
		expect(renamedPath('inbox/old.md', 'Café été')).toBe('inbox/Café été.md');
		expect(renamedPath('inbox/old.md', 'Cafe\u0301')).toBe('inbox/Caf\u00e9.md');
		expect(renamedPath('inbox/old.md', '日本 語')).toBe('inbox/日本 語.md');
		expect(renamedPath('inbox/old.md', 'a/b: c?')).toBe('inbox/a-b c.md');
		expect(renamedPath('inbox/My Note.md', 'My Note')).toBeNull();
		expect(renamedPath('work/a.md', 'b.md')).toBe('work/b.md');
		expect(renamedPath('work/a.md', 'a')).toBeNull();
		expect(renamedPath('work/a.md', '  ??  ')).toBeNull();
		expect(renamedPath('work/a.md', ' . ')).toBeNull();
		expect(editableName('inbox/Weekly sync.md')).toBe('Weekly sync');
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

	it('loads the server version with the hash a save over it must carry', async () => {
		const requestText = vi.fn(async () => 'théirs\n');
		const server = await loadServerVersion(
			{ requestText },
			{
				path: 'lore/people/ada lovelace.md'
			}
		);
		expect(requestText).toHaveBeenCalledWith('/v1/vault/files/lore/people/ada%20lovelace.md');
		expect(server).toEqual({ text: 'théirs\n', sha256: await sha256Hex('théirs\n') });

		type Options = { headers: Record<string, string> };
		const request = vi.fn<(path: string, options: Options) => Promise<undefined>>(
			async () => undefined
		);
		await saveNote({ request } as never, { path: 'inbox/a.md' }, 'merged', server.sha256);
		expect(request.mock.calls[0][1].headers['If-Match']).toBe(`"${server.sha256}"`);
	});

	it('keeps an unresolved version as a new note, never over another', async () => {
		const now = new Date('2026-11-19T18:15:00Z');
		expect(conflictCopyPath('lore/people/ada.md', now)).toBe(
			'inbox/ada-conflict-20261119-181500.md'
		);
		expect(conflictCopyPath('plan.markdown', now)).toBe('inbox/plan-conflict-20261119-181500.md');
		// The copy keeps the note's name: every route takes accents and spaces.
		expect(conflictCopyPath('lore/Café notes – été.md', now)).toBe(
			'inbox/Café notes été-conflict-20261119-181500.md'
		);
		expect(conflictCopyPath('inbox/日本語.md', now)).toBe(
			'inbox/日本語-conflict-20261119-181500.md'
		);
		expect(conflictCopyPath('inbox/My Note.md', now)).toBe(
			'inbox/My Note-conflict-20261119-181500.md'
		);
		// A long name is cut so the copy's segment stays within 199 UTF-8 bytes
		// and the path within the server's 512 characters, never mid-character.
		for (const long of ['日本語'.repeat(100), 'Notes 𝒜'.repeat(60), 'a'.repeat(600)]) {
			const copy = conflictCopyPath(`lore/${long}.md`, now);
			const segment = copy.slice('inbox/'.length);
			expect(new TextEncoder().encode(segment).length).toBeLessThanOrEqual(199);
			// UTF-16 units, never fewer than characters.
			expect(copy.length).toBeLessThanOrEqual(512);
			expect(segment.endsWith('-conflict-20261119-181500.md')).toBe(true);
			expect(() => encodeURIComponent(copy)).not.toThrow();
		}
		expect(conflictCopyPath(`lore/${'日本語'.repeat(100)}.md`, now)).toBe(
			`inbox/${'日本語'.repeat(19)}-conflict-20261119-181500.md`
		);

		const request = vi.fn(async () => undefined);
		const path = await keepConflictCopy(
			{ request } as never,
			{ path: 'lore/people/ada.md' },
			'mine',
			now
		);
		expect(path).toBe('inbox/ada-conflict-20261119-181500.md');
		expect(request).toHaveBeenCalledWith(
			'/v1/vault/files?path=inbox%2Fada-conflict-20261119-181500.md&processed=true&note=true',
			{
				method: 'POST',
				rawBody: 'mine',
				headers: { 'Content-Type': 'text/markdown', 'If-None-Match': '*' }
			}
		);
	});
});
