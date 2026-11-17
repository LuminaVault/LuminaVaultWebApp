import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BrainNode } from './brain-api';
import { categoryColour, type GraphTheme } from './graph-theme';
import {
	buildHitTree,
	create2DRenderer,
	fitView,
	fitZoomCap,
	hitTest,
	isFreshGraph,
	LabelBoxes,
	labelOffscreen,
	labelSpots,
	labelSpotsInto,
	labelsAvoidEveryPoint,
	offerLabel,
	nodeRadius,
	nextAutoView,
	placeLabel,
	recentreOnResize,
	resizeAction,
	SMALL_GRAPH,
	topTenthWeight,
	truncateLabel
} from './render-2d';
import { settleSliceAction, startPosition, type SettleSlice } from './render-2d-helpers';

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

describe('offerLabel zoom rules', () => {
	const cut = 20;
	const offer = (weight: number, zoom: number, small = false) =>
		offerLabel('p', weight, null, zoom, cut, small);

	it('always offers a lit point', () => {
		expect(offerLabel('p', 1, new Set(['p']), 0.2, cut, false)).toBe(true);
	});

	it('offers every point from zoom 1.6', () => {
		expect(offer(1, 1.6)).toBe(true);
		expect(offer(1, 1.59)).toBe(false);
	});

	it('offers every point of a small graph from zoom 0.5', () => {
		expect(SMALL_GRAPH).toBe(80);
		expect(offer(1, 0.5, true)).toBe(true);
		expect(offer(1, 1, true)).toBe(true);
		expect(offer(1, 0.49, true)).toBe(false);
		// Not small: the ordinary rules.
		expect(offer(1, 1, false)).toBe(false);
	});

	it('offers the top tenth by weight from zoom 0.9', () => {
		expect(offer(30, 0.9)).toBe(true);
		expect(offer(cut, 0.9)).toBe(true);
		expect(offer(30, 0.89)).toBe(false);
		expect(offer(1, 1.2)).toBe(false);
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

describe('fitZoomCap', () => {
	it('lets a small graph zoom in to 2.2 and caps anything larger at 1', () => {
		expect(fitZoomCap(80)).toBe(2.2);
		expect(fitZoomCap(25)).toBe(2.2);
		expect(fitZoomCap(81)).toBe(1);
		expect(fitZoomCap(1000)).toBe(1);
	});
});

describe('fitView', () => {
	const bounds = { minX: -50, minY: -25, maxX: 50, maxY: 25 };

	it('fills the canvas inside a 12% margin, up to the cap', () => {
		// 1000x600: margin 72 px, so 856x456 is available for 124x74 world units.
		const t = fitView(bounds, 1000, 600, 2.2, 12, 0.15);
		expect(t.k).toBe(2.2);
		const tight = fitView(bounds, 1000, 600, 10, 12, 0.15);
		expect(tight.k).toBeCloseTo(456 / 74);
	});

	it('centres the bounds', () => {
		const t = fitView({ minX: 0, minY: 0, maxX: 100, maxY: 40 }, 1000, 600, 1, 12, 0.15);
		expect(t.x + 50 * t.k).toBeCloseTo(500);
		expect(t.y + 20 * t.k).toBeCloseTo(300);
	});

	it('never zooms out past the minimum', () => {
		const huge = { minX: -1e5, minY: -1e5, maxX: 1e5, maxY: 1e5 };
		expect(fitView(huge, 1000, 600, 1, 12, 0.15).k).toBe(0.15);
	});
});

describe('labelsAvoidEveryPoint', () => {
	it('keeps labels off every point only in a small graph', () => {
		expect(labelsAvoidEveryPoint(80)).toBe(true);
		expect(labelsAvoidEveryPoint(81)).toBe(false);
	});
});

describe('nextAutoView', () => {
	it('starts true: a renderer begins on the automatic fit', () => {
		expect(nextAutoView(false, 'fresh-graph')).toBe(true);
		expect(nextAutoView(true, 'fresh-graph')).toBe(true);
	});

	it('turns false when the user moves the view or asks to centre a point', () => {
		expect(nextAutoView(true, 'user-zoom')).toBe(false);
		expect(nextAutoView(true, 'user-pan')).toBe(false);
		expect(nextAutoView(true, 'centre-on')).toBe(false);
	});

	it('is left alone by dragging a point', () => {
		expect(nextAutoView(true, 'point-drag')).toBe(true);
		expect(nextAutoView(false, 'point-drag')).toBe(false);
	});

	it('is restored by a fresh graph after the user moved the view', () => {
		const moved = nextAutoView(true, 'user-pan');
		expect(nextAutoView(moved, 'fresh-graph')).toBe(true);
	});
});

describe('resizeAction', () => {
	it('refits while the view is still the automatic fit', () => {
		expect(resizeAction(true, false)).toBe('refit');
	});

	it('keeps the centre once the user has moved the view', () => {
		expect(resizeAction(false, false)).toBe('recentre');
	});

	it('never refits under a point being dragged', () => {
		expect(resizeAction(true, true)).toBe('recentre');
	});
});

describe('recentreOnResize', () => {
	const t = { k: 1.5, x: 120, y: -40 };
	const worldAt = (v: { k: number; x: number; y: number }, sx: number, sy: number) => [
		(sx - v.x) / v.k,
		(sy - v.y) / v.k
	];

	it('keeps the world point under the old centre under the new centre', () => {
		const next = recentreOnResize(t, 1200, 800, 850, 800);
		const [ox, oy] = worldAt(t, 600, 400);
		const [nx, ny] = worldAt(next, 425, 400);
		expect(nx).toBeCloseTo(ox);
		expect(ny).toBeCloseTo(oy);
		const taller = recentreOnResize(t, 1200, 800, 1200, 500);
		const [hx, hy] = worldAt(taller, 600, 250);
		expect(hx).toBeCloseTo(ox);
		expect(hy).toBeCloseTo(oy);
	});

	it('leaves the scale alone', () => {
		expect(recentreOnResize(t, 1200, 800, 850, 600).k).toBe(1.5);
	});

	it('returns to the same view when the size comes back', () => {
		const back = recentreOnResize(recentreOnResize(t, 1200, 800, 850, 800), 850, 800, 1200, 800);
		expect(back).toEqual(t);
	});

	it('is a no-op when the size did not change', () => {
		expect(recentreOnResize(t, 1200, 800, 1200, 800)).toEqual(t);
	});
});

describe('labelOffscreen', () => {
	// 800x600 canvas, point radius 5, label 40 px wide, 11 px type.
	const off = (cx: number, cy: number) => labelOffscreen(cx, cy, 5, 40, 11, 800, 600);

	it('keeps a point on the canvas', () => {
		expect(off(400, 300)).toBe(false);
	});

	it('keeps a point just off an edge whose label could still show', () => {
		// Left of the canvas, but the label to its right reaches in.
		expect(off(-20, 300)).toBe(false);
		// Below the bottom edge, but the label above reaches in.
		expect(off(400, 610)).toBe(false);
	});

	it('rejects a point when every spot its label could take is off the canvas', () => {
		expect(off(-100, 300)).toBe(true);
		expect(off(830, 300)).toBe(true);
		expect(off(400, -30)).toBe(true);
		expect(off(400, 640)).toBe(true);
	});

	it('agrees with the spots themselves', () => {
		for (const [cx, cy] of [
			[-60, 300],
			[-59, 300],
			[400, -22],
			[400, 627]
		]) {
			const anyIn = labelSpots(cx, cy, 5, 40, 11).some(
				(s) => s.x1 > 0 && s.x0 < 800 && s.y1 > 0 && s.y0 < 600
			);
			expect(off(cx, cy), `${cx},${cy}`).toBe(!anyIn);
		}
	});
});

describe('labelSpotsInto', () => {
	it('writes the same spots as labelSpots into storage it reuses', () => {
		const out = labelSpotsInto([], 100, 100, 5, 40, 11);
		const first = out[0];
		expect(out).toEqual(labelSpots(100, 100, 5, 40, 11));
		labelSpotsInto(out, 300, 200, 8, 20, 11);
		expect(out[0]).toBe(first);
		expect(out).toEqual(labelSpots(300, 200, 8, 20, 11));
	});
});

describe('offerLabel', () => {
	it('offers only lit points while something is lit', () => {
		const lit = new Set(['a']);
		expect(offerLabel('a', 0, lit, 0.2, 40, false)).toBe(true);
		expect(offerLabel('b', 99, lit, 3, 40, false)).toBe(false);
	});

	it('follows the zoom rules otherwise', () => {
		expect(offerLabel('a', 1, null, 1.6, 40, false)).toBe(true);
		expect(offerLabel('a', 40, null, 0.9, 40, false)).toBe(true);
		expect(offerLabel('a', 1, null, 1, 40, false)).toBe(false);
		expect(offerLabel('a', 1, null, 0.5, 40, true)).toBe(true);
	});
});

describe('LabelBoxes.clear', () => {
	it('forgets every claimed box and can be filled again', () => {
		const boxes = new LabelBoxes();
		boxes.occupy(0, 0, 100, 20);
		expect(boxes.free(10, 5, 50, 15)).toBe(false);
		boxes.clear();
		expect(boxes.free(10, 5, 50, 15)).toBe(true);
		boxes.occupy(200, 0, 300, 20);
		expect(boxes.free(250, 5, 260, 15)).toBe(false);
		expect(boxes.free(10, 5, 50, 15)).toBe(true);
	});
});

describe('labelSpots', () => {
	// A point at (100, 100) of screen radius 5, label 40 px wide, 11 px type.
	const [below, above, right] = labelSpots(100, 100, 5, 40, 11);

	it('tries below, then above, then right, never touching the point itself', () => {
		expect(below.y0).toBeGreaterThan(105);
		expect(above.y1).toBeLessThan(95);
		expect(right.x0).toBeGreaterThan(105);
		for (const s of [below, above]) {
			expect(s.x1 - s.x0).toBe(44);
			expect(s.tx).toBe(100);
		}
		expect(right.tx).toBe((right.x0 + right.x1) / 2);
		expect(right.y0).toBeLessThan(100);
		expect(right.y1).toBeGreaterThan(100);
	});

	it('anchors the text one pixel inside the top of each box', () => {
		for (const s of [below, above, right]) expect(s.ty).toBe(s.y0 + 1);
	});
});

describe('placeLabel', () => {
	const spots = labelSpots(100, 100, 5, 40, 11);

	it('takes the first free side', () => {
		const boxes = new LabelBoxes();
		expect(placeLabel(boxes, spots, false)).toBe(spots[0]);
	});

	it('moves to the next side when a circle covers the first', () => {
		const boxes = new LabelBoxes();
		// A neighbouring point sitting just below this one.
		boxes.occupy(95, 108, 105, 118);
		expect(placeLabel(boxes, spots, false)).toBe(spots[1]);
		boxes.occupy(95, 82, 105, 92);
		expect(placeLabel(boxes, spots, false)).toBe(spots[2]);
	});

	it('skips the label when every side is covered, unless it is forced', () => {
		const boxes = new LabelBoxes();
		for (const s of spots) boxes.occupy(s.x0, s.y0, s.x1, s.y1);
		expect(placeLabel(boxes, spots, false)).toBeNull();
		expect(placeLabel(boxes, spots, true)).toBe(spots[0]);
	});

	it('claims the chosen box so a later label cannot land on it', () => {
		const boxes = new LabelBoxes();
		placeLabel(boxes, spots, false);
		expect(boxes.free(spots[0].x0, spots[0].y0, spots[0].x1, spots[0].y1)).toBe(false);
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
		expect(Array.from(out)).toHaveLength(29);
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

describe('startPosition', () => {
	it('places a newcomer the same way every time, so a filter toggle gives the same picture', () => {
		expect(startPosition('note-1', 30, -60, 3)).toEqual(startPosition('note-1', 30, -60, 3));
		expect(startPosition('lonely', 0, 0, 0)).toEqual(startPosition('lonely', 0, 0, 0));
	});

	it('starts near the mean of its placed neighbours, or near the centre', () => {
		const p = startPosition('note-1', 30, -60, 3);
		expect(Math.abs(p.x - 10)).toBeLessThanOrEqual(4);
		expect(Math.abs(p.y + 20)).toBeLessThanOrEqual(4);
		const q = startPosition('lonely', 0, 0, 0);
		expect(Math.abs(q.x)).toBeLessThanOrEqual(15);
		expect(Math.abs(q.y)).toBeLessThanOrEqual(15);
	});

	it('gives different ids different places', () => {
		const spots = new Set(
			['a', 'b', 'c', 'd', 'e'].map((id) => JSON.stringify(startPosition(id, 0, 0, 0)))
		);
		expect(spots.size).toBe(5);
	});
});

describe('settleSliceAction', () => {
	const at = (patch: Partial<SettleSlice>): SettleSlice => ({
		alpha: 0.5,
		ticks: 10,
		sliceTicks: 1,
		sliceMs: 2,
		lastTickMs: 2,
		...patch
	});

	it('always runs one tick per frame, so a slow tick still makes progress', () => {
		expect(settleSliceAction(at({ sliceTicks: 0, sliceMs: 0, lastTickMs: 40 }), 0.02)).toBe('tick');
	});

	it('runs another tick while it fits in about 8 ms, then yields to the next frame', () => {
		expect(settleSliceAction(at({ sliceMs: 4, lastTickMs: 3 }), 0.02)).toBe('tick');
		expect(settleSliceAction(at({ sliceMs: 6, lastTickMs: 3 }), 0.02)).toBe('yield');
		expect(settleSliceAction(at({ sliceMs: 9, lastTickMs: 0.1 }), 0.02)).toBe('yield');
	});

	it('is done once the layout has cooled, or after the tick cap', () => {
		expect(settleSliceAction(at({ alpha: 0.019 }), 0.02)).toBe('done');
		expect(settleSliceAction(at({ ticks: 1000 }), 0.02)).toBe('done');
		expect(settleSliceAction(at({ ticks: 999 }), 0.02)).toBe('tick');
	});
});

describe('create2DRenderer destroy', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	/** Just enough of a DOM for the renderer to start in Node, with a host that has no size yet. */
	function fakeDOM() {
		const listeners = { added: 0, removed: 0 };
		const target = () => ({
			addEventListener: () => listeners.added++,
			removeEventListener: () => listeners.removed++
		});
		const canvas = {
			...target(),
			width: 0,
			height: 0,
			style: { cssText: '', cursor: '', setProperty() {}, removeProperty() {} },
			setAttribute() {},
			getContext: () => ({}),
			remove() {}
		};
		const host = {
			style: { position: '' },
			dataset: {} as Record<string, string>,
			clientWidth: 0,
			clientHeight: 0,
			appendChild() {}
		};
		vi.stubGlobal('document', { ...target(), hidden: false, createElement: () => canvas });
		vi.stubGlobal('window', { devicePixelRatio: 1 });
		vi.stubGlobal('getComputedStyle', () => ({ position: 'static' }));
		vi.stubGlobal(
			'ResizeObserver',
			class {
				observe() {}
				disconnect() {}
			}
		);
		// oxlint-disable-next-line typescript/no-extraneous-class -- a constructible stand-in: the renderer only does `new Path2D()`
		vi.stubGlobal('Path2D', class {});
		vi.stubGlobal('requestAnimationFrame', () => 1);
		vi.stubGlobal('cancelAnimationFrame', () => {});
		return { host: host as unknown as HTMLElement, listeners };
	}

	const theme = { font: 'sans-serif' } as GraphTheme;
	const events = {
		onNodeClick() {},
		onNodeOpen() {},
		onBackgroundClick() {},
		onHover() {}
	};

	it('is a no-op the second time: the host the next renderer took over is left alone', () => {
		const { host, listeners } = fakeDOM();
		const renderer = create2DRenderer(host, theme, events);
		expect(host.style.position).toBe('relative');
		renderer.destroy();
		expect(host.style.position).toBe('');
		const removed = listeners.removed;
		// The next renderer restyles the host and counts its own frames.
		host.style.position = 'relative';
		host.dataset.draws = '3';
		renderer.destroy();
		expect(host.style.position).toBe('relative');
		expect(host.dataset.draws).toBe('3');
		expect(listeners.removed).toBe(removed);
	});
});
