import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';
import { appDeepLinkToRoute, isAppDeepLink } from '#lib/navigation/deep-links.js';

export const MAX_FINAL_MARKDOWN_CACHE_ENTRIES = 100;

const finalMarkdownCache = new Map<string, string>();
const escapedCharacterMap: Record<string, string> = {
	'&': '&amp;',
	'<': '&lt;',
	'>': '&gt;',
	'"': '&quot;',
	"'": '&#39;'
};

marked.setOptions({ gfm: true, breaks: true });

/**
 * What survives in rendered markdown. No `img`: a picture in a reply loads from
 * whatever address the model wrote, which can carry vault text out. Notes show
 * images through their own renderer, `#lib/vault/note-markdown.ts`.
 */
export const MARKDOWN_SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
	allowedTags: [
		...sanitizeHtml.defaults.allowedTags,
		'h1',
		'h2',
		'h3',
		'h4',
		'h5',
		'h6',
		'br',
		'hr',
		'pre',
		'code',
		'table',
		'thead',
		'tbody',
		'tr',
		'th',
		'td',
		'del'
	],
	allowedAttributes: {
		a: ['href', 'title'],
		code: ['class'],
		th: ['align'],
		td: ['align']
	},
	allowedSchemes: ['http', 'https', 'mailto', 'tel'],
	allowProtocolRelative: false,
	nonTextTags: ['script', 'style', 'textarea', 'option'],
	// Runs before the scheme check, so a known app link reaches it already
	// rewritten to a same-origin path and survives. See `appDeepLink`.
	transformTags: { a: appDeepLink }
};

export interface RenderChatMarkdownOptions {
	finalized?: boolean;
}

export function renderChatMarkdown(
	source: string,
	options: RenderChatMarkdownOptions = {}
): string {
	const finalized = options.finalized ?? true;
	if (!finalized) return renderPendingText(source);

	const cached = finalMarkdownCache.get(source);
	if (cached !== undefined) return cached;

	const parsed = marked.parse(source, { async: false });
	const sanitized = sanitizeHtml(parsed, MARKDOWN_SANITIZE_OPTIONS);

	rememberFinalMarkdown(source, sanitized);
	return sanitized;
}

export function clearChatMarkdownCache(): void {
	finalMarkdownCache.clear();
}

export function getChatMarkdownCacheSize(): number {
	return finalMarkdownCache.size;
}

/**
 * `luminavault://brief` and friends are the phone's links; the server puts
 * them in chat as-is. A known one becomes its web route. Any other app link
 * becomes plain text — the sanitiser would otherwise keep the `<a>` and drop
 * only its `href`, which looks like a link and goes nowhere.
 */
function appDeepLink(tagName: string, attribs: sanitizeHtml.Attributes): sanitizeHtml.Tag {
	const href = attribs.href;
	if (!href || !isAppDeepLink(href)) return { tagName, attribs };
	const route = appDeepLinkToRoute(href);
	if (route) return { tagName, attribs: { ...attribs, href: route } };
	return { tagName: 'span', attribs: {} };
}

function renderPendingText(source: string): string {
	return escapeHtml(source).replace(/\r\n|\r|\n/g, '<br>');
}

function escapeHtml(source: string): string {
	return source.replace(/[&<>"']/g, (character) => escapedCharacterMap[character]);
}

function rememberFinalMarkdown(source: string, html: string): void {
	finalMarkdownCache.set(source, html);

	while (finalMarkdownCache.size > MAX_FINAL_MARKDOWN_CACHE_ENTRIES) {
		const oldestKey = finalMarkdownCache.keys().next().value;
		if (oldestKey === undefined) break;
		finalMarkdownCache.delete(oldestKey);
	}
}
