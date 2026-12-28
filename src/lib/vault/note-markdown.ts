/**
 * Markdown for the note reader: the chat renderer's rules, plus images and the
 * boxes of to-do items.
 *
 * No image loads from the HTML this returns. An `<img>` comes out with no `src`
 * and one of two marks, which `note-images.ts` acts on:
 *
 * - `data-vault-src`: a file in the vault. It needs the bearer token.
 * - `data-remote-src`: a picture on another site. Loading it tells that site
 *   the note was opened, and an address written by an AI can carry vault text
 *   out, so it waits for the reader to ask.
 *
 * A `data:` image is already in the note and keeps its `src`.
 *
 * Image forms read: `![alt](path)`, `![alt|300](path)`, `<img src>`, and
 * Obsidian's `![[photo.png]]` / `![[photo.png|300]]`. An embed of anything else
 * (`![[Another note]]`) stays as text.
 */
import { Marked, type TokenizerAndRendererExtension, type Tokens } from 'marked';
import sanitizeHtml from 'sanitize-html';
import { MARKDOWN_SANITIZE_OPTIONS } from '#lib/chat/markdown.js';
import { isImagePath } from '#lib/vault/image-paths.js';

const EMBED = /^!\[\[([^\]\n|#]+)(?:#[^\]\n|]*)?(?:\|([^\]\n]*))?\]\]/;
const SIZE = /^(\d{1,4})(?:x\d{1,4})?$/;
const DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp|avif|svg\+xml)[;,]/i;

function escapeAttribute(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/"/g, '&quot;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');
}

const imageEmbed: TokenizerAndRendererExtension = {
	name: 'imageEmbed',
	level: 'inline',
	start: (source) => {
		const at = source.indexOf('![[');
		return at === -1 ? undefined : at;
	},
	tokenizer(source) {
		const match = EMBED.exec(source);
		if (!match) return undefined;
		const target = match[1].trim();
		if (!isImagePath(target)) return undefined;
		return { type: 'imageEmbed', raw: match[0], target, label: match[2]?.trim() ?? '' };
	},
	renderer(token: Tokens.Generic) {
		const target = String(token.target);
		const label = String(token.label);
		// Encoded, so that every `src` read below is decoded exactly once.
		const src = target.split('/').map(encodeURIComponent).join('/');
		const alt = label && !SIZE.test(label) ? label : `${target.split('/').pop()}|${label}`;
		return `<img data-embed="" src="${escapeAttribute(src)}" alt="${escapeAttribute(alt)}">`;
	}
};

const noteMarked = new Marked({ gfm: true, breaks: true, extensions: [imageEmbed] });

/** `photo|300` → the text and the width; Obsidian writes sizes this way. */
function splitSize(alt: string): { alt: string; width?: string } {
	const bar = alt.lastIndexOf('|');
	if (bar === -1) return { alt };
	const size = alt.slice(bar + 1).trim();
	if (size === '') return { alt: alt.slice(0, bar) };
	const match = SIZE.exec(size);
	return match ? { alt: alt.slice(0, bar), width: match[1] } : { alt };
}

function decode(path: string): string {
	try {
		return decodeURIComponent(path);
	} catch {
		return path; // A bare "%" in a file name.
	}
}

/** Every `<img>`, whoever wrote it, is rebuilt from nothing. */
function markImage(_tag: string, given: sanitizeHtml.Attributes): sanitizeHtml.Tag {
	const src = (given.src ?? '').trim();
	const { alt, width = given.width } = splitSize(given.alt ?? '');
	const attribs: sanitizeHtml.Attributes = { alt };
	if (given.title) attribs.title = given.title;
	if (width && /^\d{1,4}$/.test(width)) attribs.width = width;

	if (DATA_IMAGE.test(src)) {
		attribs.src = src;
	} else if (/^(?:https?:)?\/\//i.test(src)) {
		// The page is https, where a browser refuses an http picture.
		attribs['data-remote-src'] = src.replace(/^(?:https?:)?\/\//i, 'https://');
	} else if (src && !/^[a-z][a-z0-9+.-]*:/i.test(src)) {
		attribs['data-vault-src'] = decode(src.replace(/[?#].*$/s, ''));
		if (given['data-embed'] !== undefined) attribs['data-embed'] = '';
	} else {
		return { tagName: 'span', attribs: {}, text: alt };
	}
	return { tagName: 'img', attribs };
}

/** A to-do item's box, rebuilt from nothing. Any other `<input>` is dropped. */
function markCheckbox(_tag: string, given: sanitizeHtml.Attributes): sanitizeHtml.Tag {
	if (given.type?.toLowerCase() !== 'checkbox') return { tagName: 'span', attribs: {} };
	const checked = given.checked !== undefined;
	return {
		tagName: 'input',
		attribs: {
			type: 'checkbox',
			disabled: '',
			...(checked ? { checked: '' } : {}),
			'aria-label': checked ? 'Done' : 'To do'
		}
	};
}

const NOTE_SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
	...MARKDOWN_SANITIZE_OPTIONS,
	allowedTags: [...(MARKDOWN_SANITIZE_OPTIONS.allowedTags || []), 'img', 'input'],
	allowedAttributes: {
		...MARKDOWN_SANITIZE_OPTIONS.allowedAttributes,
		img: ['src', 'alt', 'title', 'width', 'data-vault-src', 'data-remote-src', 'data-embed'],
		input: ['type', 'disabled', 'checked', 'aria-label']
	},
	// The only `src` that `markImage` writes.
	allowedSchemesByTag: { img: ['data'] },
	transformTags: { ...MARKDOWN_SANITIZE_OPTIONS.transformTags, img: markImage, input: markCheckbox }
};

export function renderNoteMarkdown(source: string): string {
	return sanitizeHtml(noteMarked.parse(source, { async: false }), NOTE_SANITIZE_OPTIONS);
}
