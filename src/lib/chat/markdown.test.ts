import { afterEach, describe, expect, it } from 'vitest';
import {
	MAX_FINAL_MARKDOWN_CACHE_ENTRIES,
	clearChatMarkdownCache,
	getChatMarkdownCacheSize,
	renderChatMarkdown
} from './markdown';

describe('renderChatMarkdown', () => {
	afterEach(() => {
		clearChatMarkdownCache();
	});

	it('sanitizes finalized markdown before returning HTML', () => {
		const html = renderChatMarkdown(
			'**safe** <script>alert("x")</script> [bad](javascript:alert(1))',
			{ finalized: true }
		);

		expect(html).toContain('<strong>safe</strong>');
		expect(html).not.toContain('<script');
		expect(html).not.toContain('javascript:');
		expect(html).not.toContain('alert("x")');
	});

	it('keeps pending assistant output escaped and unparsed', () => {
		const html = renderChatMarkdown('**bold**\n<img src=x onerror=alert(1)>', {
			finalized: false
		});

		expect(html).toContain('**bold**');
		expect(html).toContain('<br>');
		expect(html).toContain('&lt;img');
		expect(html).not.toContain('<strong>');
		expect(html).not.toContain('<img');
	});

	it('renders markdown only after finalization', () => {
		const source = 'A **bold** answer';

		expect(renderChatMarkdown(source, { finalized: false })).toContain('**bold**');
		expect(renderChatMarkdown(source, { finalized: true })).toContain('<strong>bold</strong>');
	});

	it('bounds the finalized markdown cache', () => {
		for (let index = 0; index < MAX_FINAL_MARKDOWN_CACHE_ENTRIES + 3; index += 1) {
			renderChatMarkdown(`message ${index}`, { finalized: true });
		}

		expect(getChatMarkdownCacheSize()).toBe(MAX_FINAL_MARKDOWN_CACHE_ENTRIES);
	});
});
