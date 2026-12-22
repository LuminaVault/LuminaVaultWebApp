import sanitizeHtml from 'sanitize-html';
import { describe, expect, it } from 'vitest';
import { MARKDOWN_SANITIZE_OPTIONS } from '#lib/chat/markdown.js';
import { renderNoteMarkdown } from '#lib/vault/note-markdown.js';
import { parse } from './postcss';

const STYLED = '<p style="position:fixed;background:url(//evil.example/x)">hi</p>';

describe('the postcss stand-in', () => {
	it('throws, which makes sanitize-html drop the attribute', () => {
		expect(() => parse()).toThrow(/not supported/);
	});

	it('is never reached: neither chat nor notes allow a style attribute', () => {
		const allowed = Object.values(MARKDOWN_SANITIZE_OPTIONS.allowedAttributes || {}).flat();
		expect(allowed).not.toContain('style');
		expect(sanitizeHtml(STYLED, MARKDOWN_SANITIZE_OPTIONS)).toBe('<p>hi</p>');
		expect(renderNoteMarkdown(STYLED)).not.toContain('style');
	});
});
