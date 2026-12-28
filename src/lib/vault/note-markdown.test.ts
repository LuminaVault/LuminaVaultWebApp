import { describe, expect, it } from 'vitest';
import { clearChatMarkdownCache, renderChatMarkdown } from '#lib/chat/markdown.js';
import { renderNoteMarkdown } from './note-markdown';

describe('renderNoteMarkdown', () => {
	it('marks a vault image and gives it no src', () => {
		const html = renderNoteMarkdown('![A map](../files/my%20map.png)');
		expect(html).toContain('<img alt="A map" data-vault-src="../files/my map.png" />');
	});

	it('reads Obsidian embeds, with a width or a caption', () => {
		expect(renderNoteMarkdown('![[Pasted image 1.png]]')).toContain(
			'<img alt="Pasted image 1.png" data-vault-src="Pasted image 1.png" data-embed />'
		);
		const sized = renderNoteMarkdown('see ![[a/b.jpg|300x200]] here');
		expect(sized).toContain('width="300"');
		expect(sized).toContain('data-vault-src="a/b.jpg"');
		expect(sized).toContain('alt="b.jpg"');
		expect(renderNoteMarkdown('![[b.jpg|The harbour]]')).toContain('alt="The harbour"');
		expect(renderNoteMarkdown('![Harbour|120](b.jpg)')).toMatch(/alt="Harbour" width="120"/);
	});

	it('keeps a percent sign in a file name', () => {
		expect(renderNoteMarkdown('![[100%25 done.png]]')).toContain(
			'data-vault-src="100%25 done.png"'
		);
	});

	it('leaves note embeds and code alone', () => {
		expect(renderNoteMarkdown('![[Another note]]')).toContain('![[Another note]]');
		expect(renderNoteMarkdown('`![[a.png]]`')).toContain('<code>![[a.png]]</code>');
		expect(renderNoteMarkdown('```\n![[a.png]]\n```')).not.toContain('<img');
	});

	it.each([
		['markdown', '![x](https://evil.example/p.png?d=secret)'],
		['http', '![x](http://evil.example/p.png?d=secret)'],
		['no scheme', '![x](//evil.example/p.png?d=secret)'],
		['html', '<img src="https://evil.example/p.png?d=secret" alt="x">'],
		['html, upper case', '<IMG SRC="HTTPS://evil.example/p.png?d=secret" alt="x">']
	])('never lets an image on another site load by itself (%s)', (_form, source) => {
		const html = renderNoteMarkdown(source);
		expect(html).not.toMatch(/\ssrc=/i);
		expect(html).toContain('data-remote-src="https://evil.example/p.png?d=secret"');
	});

	it('drops every other way to make a browser load something', () => {
		const html = renderNoteMarkdown(
			'<img srcset="https://evil.example/a.png 2x" src="a.png" onerror="alert(1)" style="background:url(https://evil.example)">' +
				'<picture><source srcset="https://evil.example/b.png"></picture>' +
				'<img src="javascript:alert(1)" alt="js"><img src="blob:https://x/1" alt="blob">'
		);
		expect(html).not.toContain('evil.example');
		expect(html).not.toMatch(/onerror|style=|srcset|javascript:|blob:/);
		expect(html).toContain('data-vault-src="a.png"');
	});

	it('does not take its own marks from the note', () => {
		const html = renderNoteMarkdown('<img data-remote-src="https://evil.example" src="a.png">');
		expect(html).not.toContain('evil.example');
	});

	it('keeps an image written into the note itself', () => {
		const src = 'data:image/png;base64,iVBORw0KGgo=';
		expect(renderNoteMarkdown(`![dot](${src})`)).toContain(`src="${src}"`);
		expect(renderNoteMarkdown('![x](data:text/html,hi)')).not.toContain('<img');
	});

	it('still sanitises the rest, and leaves chat without images', () => {
		const source = '![x](https://evil.example/p.png) <script>alert(1)</script>';
		clearChatMarkdownCache();
		expect(renderNoteMarkdown(source)).not.toContain('alert(1)');
		expect(renderChatMarkdown(source)).not.toContain('<img');
		expect(renderChatMarkdown('![[a.png]]')).toContain('![[a.png]]');
	});

	it('shows to-do items as boxes that cannot be clicked', () => {
		const html = renderNoteMarkdown('- [ ] Buy bread\n- [x] Call Marta\n- Plain');
		expect(html).toContain('<input type="checkbox" disabled aria-label="To do" /> Buy bread');
		expect(html).toContain(
			'<input type="checkbox" disabled checked aria-label="Done" /> Call Marta'
		);
		expect(html.match(/<input/g)).toHaveLength(2);
	});

	it('removes every other kind of input, and anything added to a checkbox', () => {
		for (const type of ['text', 'password', 'image', 'submit', 'file', 'hidden']) {
			expect(renderNoteMarkdown(`<input type="${type}" src="x.png" value="v">`)).not.toContain(
				'<input'
			);
		}
		expect(renderNoteMarkdown('<input>')).not.toContain('<input');
		const html = renderNoteMarkdown(
			'<input type="checkbox" onclick="alert(1)" name="n" value="v" form="f" autofocus style="position:fixed">'
		);
		expect(html).toContain('<input type="checkbox" disabled aria-label="To do" />');
		expect(html).not.toMatch(/onclick|name=|value=|form=|autofocus|style=/);
	});

	it('leaves checkboxes out of chat', () => {
		clearChatMarkdownCache();
		expect(renderChatMarkdown('- [ ] Buy bread')).not.toContain('<input');
	});
});
