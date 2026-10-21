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

	it('turns the brief-ready message into a link to the brief tab', () => {
		const html = renderChatMarkdown('[Your brief is ready — 4 cards](luminavault://brief)');

		expect(html).toContain('<a href="/today/brief">Your brief is ready — 4 cards</a>');
		expect(html).not.toContain('luminavault:');
	});

	it('rewrites the learned and memory deep links to their web routes', () => {
		expect(renderChatMarkdown('[see](luminavault://learned)')).toContain(
			'<a href="/today?learned=1">see</a>'
		);
		expect(renderChatMarkdown('[open](luminavault://memory/mem-1)')).toContain(
			'<a href="/memories?memory=mem-1">open</a>'
		);
		expect(renderChatMarkdown('[Brief](luminavault://meeting/ev-1)')).toContain(
			'<a href="/today?meeting=ev-1">Brief</a>'
		);
	});

	it('leaves an unknown app link as plain text, not a dead link', () => {
		const html = renderChatMarkdown('[Meeting](luminavault://meetings/ev-1) soon');

		expect(html).toContain('<span>Meeting</span> soon');
		expect(html).not.toContain('<a');
		expect(html).not.toContain('luminavault:');
	});

	it('still drops other unsafe schemes and keeps ordinary links', () => {
		const html = renderChatMarkdown('[ok](https://example.com) [x](data:text/html,hi)');

		expect(html).toContain('<a href="https://example.com">ok</a>');
		expect(html).not.toContain('data:');
	});
});
