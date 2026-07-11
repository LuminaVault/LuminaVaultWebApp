import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';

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

	const parsed = marked.parse(source, { async: false }) as string;
	const sanitized = sanitizeHtml(parsed, {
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
		nonTextTags: ['script', 'style', 'textarea', 'option']
	});

	rememberFinalMarkdown(source, sanitized);
	return sanitized;
}

export function clearChatMarkdownCache(): void {
	finalMarkdownCache.clear();
}

export function getChatMarkdownCacheSize(): number {
	return finalMarkdownCache.size;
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
