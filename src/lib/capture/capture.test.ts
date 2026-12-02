/**
 * The two pure pieces of quick capture.
 *
 * `notePath` builds the vault path a captured note is written to, and a bad
 * path is not a cosmetic problem: the path is a query parameter on a raw
 * upload, so an unbounded or unsanitised slug is what turns a pasted wall of
 * text into a broken filename. `isProbablyUrl` is the guard that stops a
 * `javascript:` or `file:` string being handed to a server that will go and
 * fetch it.
 */

import { describe, expect, it } from 'vitest';
import {
	CAPTURE_CONTENT_TYPES,
	captureFile,
	detectSoleUrl,
	fileExtension,
	filePath,
	importNoteName,
	isTextNoteFile,
	isPlaceholderPath,
	isProbablyUrl,
	notePath,
	placeholderPath
} from './capture';

const AT = new Date('2026-09-12T14:30:05.000Z');

describe('notePath', () => {
	it('leads with a sortable timestamp so the inbox reads chronologically', () => {
		expect(notePath('Ship the web app', AT)).toBe('inbox/2026-09-12-14-30-05-ship-the-web-app.md');
	});

	it('names the file after the first line, not the whole note', () => {
		const path = notePath('First line\nsecond line\nthird', AT);
		expect(path).toContain('first-line');
		expect(path).not.toContain('second');
	});

	it('bounds the slug so a pasted wall of text cannot become the filename', () => {
		const slug = notePath('x'.repeat(500), AT).replace('inbox/2026-09-12-14-30-05-', '');
		expect(slug.length).toBeLessThanOrEqual(48 + '.md'.length);
	});

	it('strips punctuation rather than putting it in a path', () => {
		expect(notePath('Hello, world! (again)', AT)).toBe(
			'inbox/2026-09-12-14-30-05-hello-world-again.md'
		);
	});

	it('never leaves a trailing separator when the cut lands on punctuation', () => {
		expect(notePath('one two three!!!', AT)).not.toContain('-.md');
	});

	it('still produces a valid path when there is nothing sluggable', () => {
		// Emoji-only or symbol-only notes are real; they must not yield
		// `inbox/<stamp>-.md` or an empty segment.
		expect(notePath('🎉🎉🎉', AT)).toBe('inbox/2026-09-12-14-30-05.md');
	});

	it('keeps the path inside the inbox', () => {
		// The slug is the only caller-controlled part; it must not be able to
		// climb out of the folder.
		expect(notePath('../../etc/passwd', AT)).toBe('inbox/2026-09-12-14-30-05-etc-passwd.md');
	});
});

describe('isProbablyUrl', () => {
	it('accepts what the server can actually fetch', () => {
		expect(isProbablyUrl('https://example.com/post')).toBe(true);
		expect(isProbablyUrl('http://example.com')).toBe(true);
	});

	it('rejects a note typed into the link field', () => {
		expect(isProbablyUrl('remember to call back')).toBe(false);
		expect(isProbablyUrl('')).toBe(false);
	});

	it('rejects schemes that are not fetchable', () => {
		expect(isProbablyUrl('javascript:alert(1)')).toBe(false);
		expect(isProbablyUrl('file:///etc/passwd')).toBe(false);
		expect(isProbablyUrl('data:text/html,<script>')).toBe(false);
	});
});

describe('detectSoleUrl', () => {
	it('treats a field holding nothing but a link as a link', () => {
		expect(detectSoleUrl('https://example.com/post')).toBe('https://example.com/post');
		expect(detectSoleUrl('  https://example.com/post  ')).toBe('https://example.com/post');
	});

	it('keeps a thought about a link as a note', () => {
		// The whole point of the strictness: filing this as a bare bookmark
		// would throw away the sentence the user actually wrote.
		expect(detectSoleUrl("check out https://example.com, it's great")).toBeNull();
		expect(detectSoleUrl('https://example.com is the one')).toBeNull();
	});

	it('keeps a multi-line note a note even when a line is a link', () => {
		expect(detectSoleUrl('read later\nhttps://example.com')).toBeNull();
	});

	it('does not promote a non-fetchable scheme', () => {
		expect(detectSoleUrl('javascript:alert(1)')).toBeNull();
		expect(detectSoleUrl('file:///etc/passwd')).toBeNull();
	});

	it('is null for an empty field', () => {
		expect(detectSoleUrl('')).toBeNull();
		expect(detectSoleUrl('   ')).toBeNull();
	});
});

describe('fileExtension', () => {
	it('reads the last extension, lowercased', () => {
		expect(fileExtension('Photo.HEIC')).toBe('heic');
		expect(fileExtension('archive.tar.gz')).toBe('gz');
	});

	it('is null when there is nothing to read', () => {
		expect(fileExtension('README')).toBeNull();
		expect(fileExtension('trailing.')).toBeNull();
		// A dotfile is a name, not an extension.
		expect(fileExtension('.gitignore')).toBeNull();
	});
});

describe('filePath', () => {
	it('keeps the extension, because the server validates the header against it', () => {
		expect(filePath('Holiday Photo.jpg', AT)).toBe('inbox/2026-09-12-14-30-05-holiday-photo.jpg');
	});

	it('sorts alongside notes rather than clustering by kind', () => {
		expect(filePath('a.png', AT).startsWith('inbox/2026-09-12-14-30-05')).toBe(true);
	});

	it('bounds the slug the same way a note does', () => {
		const path = filePath(`${'x'.repeat(500)}.png`, AT);
		expect(path.length).toBeLessThanOrEqual(
			'inbox/2026-09-12-14-30-05-'.length + 48 + '.png'.length
		);
	});

	it('survives a name with nothing sluggable', () => {
		expect(filePath('🎉.png', AT)).toBe('inbox/2026-09-12-14-30-05.png');
	});
});

describe('captureFile', () => {
	it('refuses a type the vault cannot store, before any request', async () => {
		// A 400 from the server says nothing a user can act on; this says what
		// is accepted. It must also never reach the network.
		const file = new File(['x'], 'notes.docx', { type: 'application/vnd.openxmlformats' });
		await expect(captureFile(file)).rejects.toThrow(/\.docx/);
	});

	it('refuses a name with no extension at all', async () => {
		await expect(captureFile(new File(['x'], 'README'))).rejects.toThrow(
			'The vault does not take that files.'
		);
	});

	it('agrees with the server allowlist on the types browsers get wrong', () => {
		// Browsers hand back '' for .heic and disagree on .m4a, so the
		// extension has to pick the header. These are the pairs the server
		// accepts in VaultController.allowedExtensions.
		expect(CAPTURE_CONTENT_TYPES.heic).toBe('image/heic');
		expect(CAPTURE_CONTENT_TYPES.m4a).toBe('audio/mp4');
		expect(CAPTURE_CONTENT_TYPES.md).toBe('text/markdown');
	});
});

describe('importNoteName', () => {
	it('keeps a name the server already accepts unchanged', () => {
		expect(importNoteName('The_Last_Light_Universe_Bible_v0.1.md')).toBe(
			'The_Last_Light_Universe_Bible_v0.1.md'
		);
		expect(importNoteName('café.md')).toBe('café.md');
		expect(importNoteName('My Note.md')).toBe('My Note.md');
		expect(importNoteName('cafe\u0301 au lait.md')).toBe('caf\u00e9 au lait.md');
	});

	it('replaces what SanitizePath would refuse instead of dropping the file', () => {
		expect(importNoteName('My Note [draft].md')).toBe('My Note draft.md');
		expect(importNoteName('Plans 🚀 2027.markdown')).toBe('Plans 2027.markdown');
		expect(importNoteName(' lead and trail .md')).toBe('lead and trail.md');
		expect(importNoteName('tab\there\u00a0too.md')).toBe('tab here too.md');
		expect(importNoteName('a/b\\c.md')).toBe('a-b-c.md');
	});

	it('lowercases the extension and never leaves a hidden or empty name', () => {
		expect(importNoteName('README.MD')).toBe('README.md');
		expect(importNoteName('.hidden.md')).toBe('hidden.md');
		expect(importNoteName('🚀.md')).toBe('note.md');
	});

	it('adds a numbered suffix on later attempts', () => {
		expect(importNoteName('Lore.md', 2)).toBe('Lore-2.md');
	});

	it('cuts a long name by code point, within 120 characters and 199 bytes', () => {
		// 119 ASCII letters then an astral character: a UTF-16 slice at 120
		// would keep half of it.
		const astral = `${'a'.repeat(119)}𝒜${'b'.repeat(20)}.md`;
		const cut = importNoteName(astral);
		expect(cut).toBe(`${'a'.repeat(119)}𝒜.md`);
		expect(() => encodeURIComponent(cut)).not.toThrow();

		const cjk = importNoteName(`${'日本語'.repeat(60)}.md`, 20);
		expect(new TextEncoder().encode(cjk).length).toBeLessThanOrEqual(199);
		expect(cjk.endsWith('-20.md')).toBe(true);
	});
});

describe('isTextNoteFile', () => {
	it('is markdown and plain text only', () => {
		expect(isTextNoteFile('a.md')).toBe(true);
		expect(isTextNoteFile('a.MARKDOWN')).toBe(true);
		expect(isTextNoteFile('a.txt')).toBe(true);
		expect(isTextNoteFile('a.pdf')).toBe(false);
		expect(isTextNoteFile('md')).toBe(false);
	});
});

describe('placeholder paths', () => {
	it('are recognisable, so a row that cannot be reconciled is cleared explicitly', () => {
		const path = placeholderPath();
		expect(isPlaceholderPath(path)).toBe(true);
		// A real vault path must never be mistaken for one.
		expect(isPlaceholderPath('inbox/2026-09-12-14-30-05-note.md')).toBe(false);
		expect(isPlaceholderPath('work/photo.png')).toBe(false);
	});

	it('are unique per capture', () => {
		expect(placeholderPath()).not.toBe(placeholderPath());
	});
});
