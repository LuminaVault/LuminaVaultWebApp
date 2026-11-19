import { describe, expect, it } from 'vitest';
import { Language, defineLanguageFacet } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { GFM, parser } from '@lezer/markdown';
import { previewRanges, type PreviewRange } from './live-preview';

const markdown = new Language(defineLanguageFacet(), parser.configure([GFM]), [], 'markdown');

/** The editor's state for `doc`, with the cursor at `cursor`. */
function stateOf(doc: string, cursor = doc.length) {
	return EditorState.create({ doc, extensions: [markdown], selection: { anchor: cursor } });
}

/** What the reader sees: the text with every hidden range removed. */
function shown(doc: string, cursor?: number): string {
	const hidden = previewRanges(stateOf(doc, cursor))
		.filter((r) => r.kind === 'hide')
		.sort((a, b) => b.from - a.from);
	let text = doc;
	for (const r of hidden) text = text.slice(0, r.from) + text.slice(r.to);
	return text;
}

function of(kind: PreviewRange['kind'], doc: string, cursor?: number) {
	return previewRanges(stateOf(doc, cursor))
		.filter((r) => r.kind === kind)
		.map((r) => (kind === 'heading' ? `h${r.level}@${r.from}` : doc.slice(r.from, r.to)));
}

// Every case ends with a plain last line, where the cursor sits by default.
const END = '\n\nend';

describe('live preview', () => {
	it('hides a heading mark off the cursor line and sizes the line', () => {
		const doc = `## Plan${END}`;
		expect(shown(doc)).toBe(`Plan${END}`);
		expect(of('heading', doc)).toEqual(['h2@0']);
	});

	it('hides a closing heading mark too', () => {
		expect(shown(`# Plan #${END}`)).toBe(`Plan${END}`);
	});

	it('shows the syntax, dimmed, on the line being edited', () => {
		const doc = `## Plan *now*${END}`;
		expect(shown(doc, 4)).toBe(doc);
		expect(of('dim', doc, 4)).toEqual(['## ', '*', '*']);
		expect(of('heading', doc, 4), 'still a heading while editing').toEqual(['h2@0']);
	});

	it('keeps syntax on every line a selection touches', () => {
		const doc = '# One\n\n*two*\n\n**three**';
		const state = EditorState.create({
			doc,
			extensions: [markdown],
			selection: { anchor: 0, head: 9 }
		});
		const hidden = previewRanges(state)
			.filter((r) => r.kind === 'hide')
			.map((r) => doc.slice(r.from, r.to));
		expect(hidden).toEqual(['**', '**']);
	});

	it('hides emphasis, strong, strikethrough and inline code markers', () => {
		expect(shown(`*em* **strong** ~~gone~~ \`code\`${END}`)).toBe(`em strong gone code${END}`);
		expect(of('code', `a \`code\` b${END}`)).toEqual(['code']);
	});

	it('shows only the text of a link', () => {
		const doc = `see [the docs](https://example.com "Docs") now${END}`;
		expect(shown(doc)).toBe(`see the docs now${END}`);
		expect(of('link', doc)).toEqual(['the docs']);
	});

	it('leaves wikilinks, reference links, bare brackets and task boxes alone', () => {
		for (const text of [
			'[[note]]',
			'[[note#Heading|alias]]',
			'[ref][label]',
			'[bare]',
			'- [ ] task',
			'- [x] done'
		]) {
			const doc = `${text}${END}`;
			expect(shown(doc), text).toBe(doc);
			expect(of('link', doc), text).toEqual([]);
		}
	});

	it('leaves images, autolinks and empty links alone', () => {
		for (const text of ['![alt](a.png)', '<https://example.com>', '[](https://example.com)']) {
			const doc = `${text}${END}`;
			expect(shown(doc), text).toBe(doc);
		}
	});

	it('touches nothing inside a code block', () => {
		const doc = `\`\`\`md\n# not a heading\n*not em* [x](y)\n\`\`\`${END}`;
		expect(previewRanges(stateOf(doc))).toEqual([]);
	});

	it('dims a quote mark and a setext underline instead of removing them', () => {
		const doc = `> quoted\n\nTitle\n===${END}`;
		expect(shown(doc)).toBe(doc);
		expect(of('dim', doc)).toEqual(['>', '===']);
		expect(of('heading', doc)).toEqual(['h1@10']);
	});

	it('never hides across a line break', () => {
		const doc = `[text](\nhttps://example.com)${END}`;
		expect(shown(doc)).toBe(doc);
	});

	it('only reports what is in the asked range', () => {
		const doc = `# One\n\n# Two${END}`;
		const state = stateOf(doc);
		expect(previewRanges(state, 7, 12).every((r) => r.from >= 7)).toBe(true);
	});
});
