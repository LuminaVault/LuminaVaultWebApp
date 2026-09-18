import { describe, expect, it } from 'vitest';
import { isTextFile, linkAttachment, readAttachments, MAX_ATTACHMENT_BYTES } from './attachments';

function file(name: string, content: string, type = ''): File {
	return new File([content], name, { type });
}

describe('isTextFile', () => {
	it('accepts by mime type', () => {
		expect(isTextFile(file('a', 'x', 'text/plain'))).toBe(true);
		expect(isTextFile(file('a', 'x', 'application/json'))).toBe(true);
	});

	it('accepts by extension when the browser gives no type', () => {
		// Dropped files frequently arrive with an empty type, which is why
		// extension is a fallback rather than a nicety.
		expect(isTextFile(file('notes.md', 'x'))).toBe(true);
		expect(isTextFile(file('main.swift', 'x'))).toBe(true);
		expect(isTextFile(file('README.MD', 'x'))).toBe(true);
	});

	it('rejects binaries rather than guessing', () => {
		// Reading a PDF as text produces mojibake, not an error, so the user
		// would send nonsense and never know.
		expect(isTextFile(file('scan.pdf', 'x', 'application/pdf'))).toBe(false);
		expect(isTextFile(file('photo.png', 'x', 'image/png'))).toBe(false);
	});
});

describe('readAttachments', () => {
	it('reads text files into the wire shape', async () => {
		const { attachments, rejected } = await readAttachments([file('a.md', 'hello')]);
		expect(rejected).toHaveLength(0);
		expect(attachments).toEqual([{ kind: 'text', name: 'a.md', text: 'hello' }]);
	});

	/// Dropping five files and losing all of them because one was a PDF is
	/// worse than attaching four and saying which one did not make it.
	it('keeps what it can and reports what it could not', async () => {
		const { attachments, rejected } = await readAttachments([
			file('good.md', 'hello'),
			file('bad.pdf', 'x', 'application/pdf'),
			file('empty.txt', '   ')
		]);
		expect(attachments.map((a) => a.name)).toEqual(['good.md']);
		expect(rejected.map((r) => r.name).sort()).toEqual(['bad.pdf', 'empty.txt']);
	});

	it('refuses an oversized file rather than truncating it silently', async () => {
		const huge = file('big.txt', 'x'.repeat(MAX_ATTACHMENT_BYTES + 1));
		const { attachments, rejected } = await readAttachments([huge]);
		expect(attachments).toHaveLength(0);
		expect(rejected[0].reason).toBe('too large');
	});

	it('returns empty for no files', async () => {
		const { attachments, rejected } = await readAttachments([]);
		expect(attachments).toHaveLength(0);
		expect(rejected).toHaveLength(0);
	});
});

describe('linkAttachment', () => {
	it('labels a link by host', () => {
		expect(linkAttachment('https://example.com/a/b')).toEqual({
			kind: 'link',
			name: 'example.com',
			url: 'https://example.com/a/b'
		});
	});

	it('falls back to the raw string when it will not parse', () => {
		expect(linkAttachment('not a url').name).toBe('not a url');
	});
});
