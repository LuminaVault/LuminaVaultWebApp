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
import { isProbablyUrl, notePath } from './capture';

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
