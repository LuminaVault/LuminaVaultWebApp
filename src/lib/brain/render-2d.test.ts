import { describe, expect, it } from 'vitest';
import type { BrainNode } from './brain-api';
import { categoryColour, type GraphTheme } from './graph-theme';
import {
	buildHitTree,
	hitTest,
	isFreshGraph,
	labelCandidates,
	labelVisible,
	LabelBoxes,
	nodeRadius,
	topTenthWeight,
	truncateLabel
} from './render-2d';

const point = (kind: BrainNode['kind'], weight: number) => ({ kind, weight });

describe('nodeRadius', () => {
	it('grows an item with the square root of its link count, capped at 12', () => {
		expect(nodeRadius(point('note', 0))).toBe(4);
		expect(nodeRadius(point('memory', 4))).toBeCloseTo(7.2);
		expect(nodeRadius(point('note', 100))).toBe(12);
	});

	it('keeps hubs smaller, capped at 9', () => {
		expect(nodeRadius(point('tag', 0))).toBe(3);
		expect(nodeRadius(point('author', 4))).toBe(5);
		expect(nodeRadius(point('space', 100))).toBe(9);
	});
});

describe('topTenthWeight', () => {
	it('is the lightest weight among the heaviest tenth', () => {
		const weights = Array.from({ length: 20 }, (_, i) => i + 1); // 1..20
		expect(topTenthWeight(weights)).toBe(19);
	});

	it('never lets a weightless point into the top tenth', () => {
		expect(topTenthWeight([0, 0, 0])).toBe(1);
		expect(topTenthWeight([])).toBe(1);
	});
});

describe('labelVisible', () => {
	const light = { weight: 1 };
	const heavy = { weight: 30 };
	const cut = 20;

	it('always shows a lit or selected point', () => {
		expect(labelVisible(light, 0.2, cut, true)).toBe(true);
	});

	it('shows every point from zoom 1.6', () => {
		expect(labelVisible(light, 1.6, cut, false)).toBe(true);
		expect(labelVisible(light, 1.59, cut, false)).toBe(false);
	});

	it('shows the top tenth by weight from zoom 0.9', () => {
		expect(labelVisible(heavy, 0.9, cut, false)).toBe(true);
		expect(labelVisible({ weight: cut }, 0.9, cut, false)).toBe(true);
		expect(labelVisible(heavy, 0.89, cut, false)).toBe(false);
		expect(labelVisible(light, 1.2, cut, false)).toBe(false);
	});
});

describe('hitTest', () => {
	const tree = buildHitTree([
		{ id: 'a', x: 0, y: 0, r: 4 },
		{ id: 'b', x: 20, y: 0, r: 4 },
		{ id: 'big', x: 200, y: 0, r: 12 }
	]);

	it('picks the nearest point within the hit radius', () => {
		expect(hitTest(tree, 3, 0, 1)).toBe('a');
		expect(hitTest(tree, 9, 0, 1)).toBe('a');
		expect(hitTest(tree, 11, 0, 1)).toBe('b');
		expect(hitTest(tree, 16, 1, 1)).toBe('b');
	});

	it('returns null outside the hit radius', () => {
		// At zoom 1 the floor is 10 world units.
		expect(hitTest(tree, 0, 10.5, 1)).toBeNull();
		expect(hitTest(tree, 100, 0, 1)).toBeNull();
	});

	it('uses the point radius when it is larger than the floor', () => {
		// At zoom 4 the floor is 2.5, but the big point is 12 across.
		expect(hitTest(tree, 211, 0, 4)).toBe('big');
		expect(hitTest(tree, 3.5, 0, 4)).toBe('a');
		expect(hitTest(tree, 5, 0, 4)).toBeNull();
	});

	it('enlarges the hit radius when zoomed out', () => {
		// At zoom 0.2 the floor is 50 world units.
		expect(hitTest(tree, 0, 15, 1)).toBeNull();
		expect(hitTest(tree, 0, 15, 0.2)).toBe('a');
		expect(hitTest(tree, 0, 49, 0.2)).toBe('a');
		expect(hitTest(tree, 0, 60, 0.2)).toBeNull();
	});

	it('returns null for an empty tree', () => {
		expect(hitTest(buildHitTree([]), 0, 0, 1)).toBeNull();
	});
});

describe('isFreshGraph', () => {
	const known = new Set(['a', 'b']);
	const isKnown = (id: string) => known.has(id);

	it('is fresh when none of the ids are known', () => {
		expect(isFreshGraph(['x', 'y'], isKnown)).toBe(true);
	});

	it('is not fresh when any id is known', () => {
		expect(isFreshGraph(['x', 'b'], isKnown)).toBe(false);
	});

	it('is never fresh when the graph is empty, so parked positions survive', () => {
		expect(isFreshGraph([], isKnown)).toBe(false);
		expect(isFreshGraph([], () => false)).toBe(false);
	});
});

describe('labelCandidates', () => {
	// Heaviest first, as the renderer keeps them.
	const pts = [
		{ id: 'hub', weight: 40 },
		{ id: 'mid', weight: 10 },
		{ id: 'sel', weight: 3 },
		{ id: 'low', weight: 1 }
	];
	const weightOf = (p: { weight: number }) => p.weight;
	const run = (selected: string[], lit: string[] | null, zoom: number, topTenth = 40) =>
		[...labelCandidates(pts, weightOf, new Set(selected), lit && new Set(lit), zoom, topTenth)].map(
			([p, force]) => `${p.id}${force ? '!' : ''}`
		);

	it('offers selected points first and forced, then the rest by the zoom rules', () => {
		expect(run(['sel'], null, 1)).toEqual(['sel!', 'hub']);
		expect(run([], null, 1.6)).toEqual(['hub', 'mid', 'sel', 'low']);
		expect(run([], null, 0.5)).toEqual([]);
	});

	it('offers only lit points while something is lit, whatever the zoom', () => {
		expect(run(['sel'], ['sel', 'low'], 2)).toEqual(['sel!', 'low']);
		expect(run([], ['mid'], 0.2)).toEqual(['mid']);
	});
});

describe('LabelBoxes', () => {
	it('refuses a label that overlaps one already placed, across grid cells', () => {
		const boxes = new LabelBoxes();
		expect(boxes.place(50, 10, 150, 23)).toBe(true);
		expect(boxes.place(140, 20, 200, 33)).toBe(false);
		expect(boxes.place(150, 10, 200, 23)).toBe(true);
		expect(boxes.place(50, 23, 150, 36)).toBe(true);
	});

	it('places a forced label regardless and still blocks later ones', () => {
		const boxes = new LabelBoxes();
		boxes.place(0, 0, 100, 13);
		expect(boxes.place(10, 5, 60, 18, true)).toBe(true);
		expect(boxes.place(55, 15, 90, 28)).toBe(false);
	});
});

describe('truncateLabel', () => {
	it('keeps short labels as they are', () => {
		expect(truncateLabel('Go notes')).toBe('Go notes');
		expect(truncateLabel('x'.repeat(28))).toBe('x'.repeat(28));
	});

	it('cuts long labels to 28 characters with an ellipsis', () => {
		const out = truncateLabel('A rather long title for a note about graphs');
		expect(out).toBe('A rather long title for a no…');
		expect([...out].length).toBe(29);
	});
});

describe('categoryColour', () => {
	const theme = {
		categories: ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8']
	} as GraphTheme;
	const order = Array.from({ length: 10 }, (_, i) => `k${i}`);

	it('is stable for the same key and order', () => {
		expect(categoryColour(theme, 'k3', order)).toBe('c4');
		expect(categoryColour(theme, 'k3', [...order])).toBe('c4');
	});

	it('wraps after eight', () => {
		expect(categoryColour(theme, 'k0', order)).toBe('c1');
		expect(categoryColour(theme, 'k8', order)).toBe('c1');
		expect(categoryColour(theme, 'k9', order)).toBe('c2');
	});

	it('gives a key outside the order a stable swatch from the palette', () => {
		const first = categoryColour(theme, 'stranger', order);
		expect(theme.categories).toContain(first);
		expect(categoryColour(theme, 'stranger', order)).toBe(first);
	});
});
