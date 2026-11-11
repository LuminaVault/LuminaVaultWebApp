import { describe, expect, it } from 'vitest';
import { graphQuery, type GraphRequest } from './brain-api';

const base: GraphRequest = { vaults: null, focus: null, depth: 1, similar: false };
const ALL = 'link%2Csource%2Ctag%2Cauthor%2Centity%2Cspace';

function params(url: string): URLSearchParams {
	return new URLSearchParams(url.split('?')[1]);
}

describe('graphQuery', () => {
	it('builds the unfocused default request', () => {
		expect(graphQuery(base)).toBe(`/v1/brain/graph?links=${ALL}&limit=800`);
	});

	it('appends similar to the link list when asked', () => {
		expect(graphQuery({ ...base, similar: true })).toBe(
			`/v1/brain/graph?links=${ALL}%2Csimilar&limit=800`
		);
	});

	it('adds focus and depth, drops limit and the author link when focused', () => {
		const url = graphQuery({ ...base, focus: 'ABC' });
		const p = params(url);
		expect(p.get('focus')).toBe('ABC');
		expect(p.get('depth')).toBe('1');
		expect(p.has('limit')).toBe(false);
		expect(p.get('links')).toBe('link,source,tag,entity,space');
		expect(p.get('links')?.split(',')).not.toContain('author');
	});

	it('keeps the author link when focused on an author hub', () => {
		const p = params(graphQuery({ ...base, focus: 'author:user:ABC' }));
		expect(p.get('focus')).toBe('author:user:ABC');
		expect(p.get('links')).toBe('link,source,tag,author,entity,space');
		// Any other hub, or a note, still leaves authors out.
		for (const focus of ['tag:author', 'entity:hermes', 'AAAAAAAA-0000-4000-8000-000000000001']) {
			expect(
				params(graphQuery({ ...base, focus }))
					.get('links')
					?.split(',')
			).not.toContain('author');
		}
	});

	it('caps an author focus by limit and depth 1: a hub can pull in thousands', () => {
		const p = params(graphQuery({ ...base, focus: 'author:user:ABC', depth: 3 }));
		expect(p.get('limit')).toBe('800');
		expect(p.get('depth')).toBe('1');
		// Any other focus is bounded by depth alone.
		expect(params(graphQuery({ ...base, focus: 'tag:author', depth: 3 })).has('limit')).toBe(false);
	});

	it('keeps similar last on a focused request', () => {
		const p = params(graphQuery({ ...base, focus: 'ABC', similar: true }));
		expect(p.get('links')).toBe('link,source,tag,entity,space,similar');
	});

	it('joins the vault ids', () => {
		expect(params(graphQuery({ ...base, vaults: ['A', 'B'] })).get('vaults')).toBe('A,B');
		expect(graphQuery({ ...base, vaults: ['A', 'B'] })).toContain('vaults=A%2CB');
	});

	it('treats null and an empty vault list as all vaults', () => {
		expect(graphQuery({ ...base, vaults: [] })).toBe(graphQuery(base));
		expect(params(graphQuery(base)).has('vaults')).toBe(false);
	});

	it('clamps depth to 1..3', () => {
		const depth = (d: number) =>
			params(graphQuery({ ...base, focus: 'ABC', depth: d })).get('depth');
		expect(depth(0)).toBe('1');
		expect(depth(-4)).toBe('1');
		expect(depth(2)).toBe('2');
		expect(depth(9)).toBe('3');
		expect(depth(2.7)).toBe('2');
	});
});
