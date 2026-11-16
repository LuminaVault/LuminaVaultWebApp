import { describe, expect, it } from 'vitest';
import {
	completionText,
	headingsOf,
	noteName,
	rankHeadings,
	rankNotes,
	wikilinkContext
} from './wikilink-complete';

describe('wikilinkContext', () => {
	it('finds an open link and its query', () => {
		expect(wikilinkContext('See [[Wee')).toEqual({ start: 6, query: 'Wee' });
		expect(wikilinkContext('[[')).toEqual({ start: 2, query: '' });
	});

	it('splits note and heading at #', () => {
		expect(wikilinkContext('x [[Plan#Go')).toEqual({
			start: 4,
			query: 'Plan#Go',
			note: 'Plan',
			heading: 'Go'
		});
	});

	it('ignores closed links, aliases and plain brackets', () => {
		expect(wikilinkContext('[[Done]] and more')).toBeNull();
		expect(wikilinkContext('[[Note|alias')).toBeNull();
		expect(wikilinkContext('a [b] c')).toBeNull();
		expect(wikilinkContext('no link here')).toBeNull();
		expect(wikilinkContext('[[a [x')).toBeNull();
	});

	it('uses the last [[ on the line', () => {
		expect(wikilinkContext('[[One]] then [[Tw')?.query).toBe('Tw');
	});
});

describe('rankNotes', () => {
	const paths = [
		'inbox/Weekly-sync.md',
		'work/Sync-notes.md',
		'work/plan.md',
		'ideas/plan.md',
		'inbox/photo.jpg',
		'daily/2026-11-16.md'
	];

	it('ranks prefix, then name, then path matches; markdown only', () => {
		const out = rankNotes(paths, 'sync');
		expect(out.map((o) => o.path)).toEqual(['work/Sync-notes.md', 'inbox/Weekly-sync.md']);
		expect(out[0]).toEqual({ label: 'Sync-notes', detail: 'work', path: 'work/Sync-notes.md' });
		expect(rankNotes(paths, 'daily').map((o) => o.path)).toEqual(['daily/2026-11-16.md']);
		expect(rankNotes(paths, 'photo')).toEqual([]);
	});

	it('links clashing names by path', () => {
		const out = rankNotes(paths, 'plan');
		expect(out.map((o) => o.label).sort()).toEqual(['ideas/plan', 'work/plan']);
	});

	it('lists everything for an empty query, up to the limit', () => {
		expect(rankNotes(paths, '', 3)).toHaveLength(3);
	});
});

describe('headings', () => {
	it('reads ATX headings outside code fences', () => {
		const md = '# Title\n\ntext\n## Next steps ##\n```\n# not a heading\n```\n### Done\n#nope';
		expect(headingsOf(md)).toEqual(['Title', 'Next steps', 'Done']);
	});

	it('ranks by prefix then substring', () => {
		expect(rankHeadings(['Goals', 'Next goals', 'Risks', 'Goals'], 'go')).toEqual([
			'Goals',
			'Next goals'
		]);
		expect(rankHeadings(['A', 'B'], '')).toEqual(['A', 'B']);
	});
});

describe('completion text', () => {
	it('adds ]] unless the line already closes the link', () => {
		expect(completionText('Plan', '')).toBe('Plan]]');
		expect(completionText('Plan', ' and')).toBe('Plan]]');
		expect(completionText('Plan#Goals', ']] rest')).toBe('Plan#Goals');
	});

	it('names notes without folders or extensions', () => {
		expect(noteName('a/b/Note.markdown')).toBe('Note');
	});
});
