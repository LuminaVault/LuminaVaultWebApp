import { describe, expect, it } from 'vitest';
import type { BrainGraph } from './brain-api';
import { defaultFilters, visibleGraph } from './graph-model';
import { GraphSelection } from './selection.svelte';

const V = 'AAAAAAAA-0000-0000-0000-000000000001';
const graph: BrainGraph = {
	generatedAt: '2026-11-11T00:00:00Z',
	truncated: false,
	vaults: [{ id: V, name: 'Personal', personal: true }],
	nodes: ['a', 'b', 'c', 'd'].map((id) => ({
		id,
		kind: 'note' as const,
		label: id,
		weight: 0,
		vaultID: V
	})),
	edges: [
		{ from: 'a', to: 'b', kind: 'link' },
		{ from: 'b', to: 'c', kind: 'link' }
	]
};
const { index } = visibleGraph(graph, defaultFilters());

describe('GraphSelection.click', () => {
	it('selects only an unselected point on a plain click', () => {
		const s = new GraphSelection();
		s.click('a', false);
		s.click('b', false);
		expect(s.selected).toEqual(['b']);
	});

	it('clears when the only selected point is clicked plainly', () => {
		const s = new GraphSelection();
		s.click('a', false);
		s.click('a', false);
		expect(s.selected).toEqual([]);
	});

	it('selects only the clicked point when it is one of several', () => {
		const s = new GraphSelection();
		s.click('a', true);
		s.click('b', true);
		s.click('a', false);
		expect(s.selected).toEqual(['a']);
	});

	it('toggles on an additive click and leaves the rest', () => {
		const s = new GraphSelection();
		s.click('a', true);
		s.click('b', true);
		s.click('c', true);
		s.click('b', true);
		expect(s.selected).toEqual(['a', 'c']);
	});

	it('reassigns the array on every change', () => {
		const s = new GraphSelection();
		const before = s.selected;
		s.click('a', true);
		expect(s.selected).not.toBe(before);
		expect(before).toEqual([]);
	});
});

describe('GraphSelection.selectGroup', () => {
	it('replaces the selection, in order, without duplicates', () => {
		const s = new GraphSelection();
		s.click('d', false);
		s.selectGroup(['a', 'b', 'a'], false);
		expect(s.selected).toEqual(['a', 'b']);
	});

	it('unions when additive, keeping the order picked', () => {
		const s = new GraphSelection();
		s.click('b', false);
		s.selectGroup(['a', 'b', 'c'], true);
		expect(s.selected).toEqual(['b', 'a', 'c']);
	});
});

describe('GraphSelection.remove, clear, hover', () => {
	it('removes a selected id', () => {
		const s = new GraphSelection();
		s.selectGroup(['a', 'b'], false);
		s.remove('a');
		expect(s.selected).toEqual(['b']);
	});

	it('is a no-op for an id that is not selected', () => {
		const s = new GraphSelection();
		s.selectGroup(['a'], false);
		const before = s.selected;
		s.remove('z');
		expect(s.selected).toBe(before);
	});

	it('clear empties the selection', () => {
		const s = new GraphSelection();
		s.selectGroup(['a', 'b'], false);
		s.clear();
		expect(s.selected).toEqual([]);
	});

	it('setHover sets and clears hover', () => {
		const s = new GraphSelection();
		s.setHover('a');
		expect(s.hover).toBe('a');
		s.setHover(null);
		expect(s.hover).toBeNull();
	});
});

describe('GraphSelection.prune', () => {
	it('drops hidden ids, keeps the order of the rest, and clears a hidden hover', () => {
		const s = new GraphSelection();
		s.selectGroup(['c', 'a', 'b'], false);
		s.setHover('a');
		s.prune(new Set(['c', 'b']));
		expect(s.selected).toEqual(['c', 'b']);
		expect(s.hover).toBeNull();
	});

	it('keeps a visible hover and leaves the selection alone when nothing is hidden', () => {
		const s = new GraphSelection();
		s.selectGroup(['a', 'b'], false);
		s.setHover('b');
		const before = s.selected;
		s.prune(new Set(['a', 'b', 'c']));
		expect(s.selected).toBe(before);
		expect(s.hover).toBe('b');
	});
});

describe('GraphSelection.highlight', () => {
	it('has lit null when nothing is selected or hovered', () => {
		const h = new GraphSelection().highlight(index);
		expect(h.lit).toBeNull();
		expect(h.hover).toBeNull();
		expect([...h.selected]).toEqual([]);
	});

	it('lights the selection and its neighbours', () => {
		const s = new GraphSelection();
		s.click('a', false);
		const h = s.highlight(index);
		expect([...h.selected]).toEqual(['a']);
		expect([...(h.lit ?? [])].sort()).toEqual(['a', 'b']);
	});

	it('includes the hovered point and its neighbours', () => {
		const s = new GraphSelection();
		s.click('a', false);
		s.setHover('c');
		const h = s.highlight(index);
		expect(h.hover).toBe('c');
		expect([...(h.lit ?? [])].sort()).toEqual(['a', 'b', 'c']);
	});

	it('lights a hover on its own', () => {
		const s = new GraphSelection();
		s.setHover('b');
		expect([...(s.highlight(index).lit ?? [])].sort()).toEqual(['a', 'b', 'c']);
	});
});
