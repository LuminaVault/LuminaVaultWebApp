import { describe, expect, it } from 'vitest';
import {
	autoRotateAllowed,
	constellationEdges,
	depthOrder,
	easeInOutCubic,
	frameCloud,
	growCapacity,
	isLightBackground,
	parseColour,
	pickStar,
	projectPoints,
	rankLabels,
	REST_EDGE_LIMIT,
	restingEdges,
	starBrightness,
	starPixelSize,
	TIER_HIDDEN,
	TIER_LIT,
	TIER_OTHER,
	TIER_SELECTED,
	viewPlanePosition
} from './render-3d-helpers';

// Column-major, as three.js stores Matrix4.elements.
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

describe('parseColour', () => {
	it('reads hex, short hex, and both rgb() syntaxes as 0–1 sRGB', () => {
		expect(parseColour('#ff8000')).toEqual([1, 128 / 255, 0]);
		expect(parseColour('#fff')).toEqual([1, 1, 1]);
		expect(parseColour('rgb(255, 0, 51)')).toEqual([1, 0, 0.2]);
		expect(parseColour('rgb(255 0 51 / 0.5)')).toEqual([1, 0, 0.2]);
		expect(parseColour('rgba(0,0,0,0.3)')).toEqual([0, 0, 0]);
	});

	it('returns null for what it cannot read', () => {
		expect(parseColour('gray')).toBeNull();
		expect(parseColour('')).toBeNull();
		expect(parseColour('#12')).toBeNull();
	});
});

describe('isLightBackground', () => {
	it('tells the app backgrounds apart by luminance', () => {
		expect(isLightBackground('#f5f1e9')).toBe(true);
		expect(isLightBackground('#0a0f18')).toBe(false);
		expect(isLightBackground('#180c12')).toBe(false);
		expect(isLightBackground('rgb(250 250 250)')).toBe(true);
	});

	it('treats an unreadable colour as dark', () => {
		expect(isLightBackground('gray')).toBe(false);
	});
});

describe('growCapacity', () => {
	it('keeps a capacity that fits and doubles one that does not', () => {
		expect(growCapacity(512, 400)).toBe(512);
		expect(growCapacity(512, 512)).toBe(512);
		expect(growCapacity(512, 513)).toBe(1024);
		expect(growCapacity(512, 3000)).toBe(4096);
	});

	it('starts from a floor', () => {
		expect(growCapacity(0, 1)).toBe(256);
		expect(growCapacity(0, 0)).toBe(256);
	});
});

describe('starBrightness', () => {
	it('is stable per id, varies between ids, and grows with weight', () => {
		expect(starBrightness('a', 2)).toBe(starBrightness('a', 2));
		const many = new Set(['a', 'b', 'c', 'd', 'e'].map((id) => starBrightness(id, 0)));
		expect(many.size).toBeGreaterThan(1);
		expect(starBrightness('a', 16)).toBeGreaterThan(starBrightness('a', 0));
		for (const w of [0, 1, 100]) {
			expect(starBrightness('x', w)).toBeGreaterThan(0.3);
			expect(starBrightness('x', w)).toBeLessThanOrEqual(1);
		}
	});
});

describe('starPixelSize', () => {
	it('shrinks with distance but never below the floor or above the ceiling', () => {
		expect(starPixelSize(10, 100, 500, 3, 64)).toBeCloseTo(50);
		expect(starPixelSize(10, 200, 500, 3, 64)).toBeCloseTo(25);
		expect(starPixelSize(10, 1e6, 500, 3, 64)).toBe(3);
		expect(starPixelSize(10, 1, 500, 3, 64)).toBe(64);
	});
});

describe('projectPoints', () => {
	it('maps clip space to screen px with y down, and marks points behind the camera', () => {
		const positions = new Float32Array([0, 0, 0, 1, 1, 0, -1, -1, 0]);
		const out = new Float32Array(9);
		projectPoints(out, positions, 3, IDENTITY, 200, 100);
		expect([...out.slice(0, 3)]).toEqual([100, 50, 1]);
		expect([...out.slice(3, 6)]).toEqual([200, 0, 1]);
		expect([...out.slice(6, 9)]).toEqual([0, 100, 1]);

		// w = -z: a point at z = +1 is behind the camera.
		const perspective = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, -1, 0, 0, 0, 0];
		projectPoints(out, new Float32Array([0, 0, 1]), 1, perspective, 200, 100);
		expect(Number.isNaN(out[0])).toBe(true);
	});
});

describe('pickStar', () => {
	const screen = new Float32Array([10, 10, 5, 100, 100, 5, 104, 100, 2, Number.NaN, 0, 0]);
	const radii = new Float32Array([2, 30, 2, 2]);

	it('picks a star within max(radius, floor)', () => {
		expect(pickStar(screen, radii, 4, 12, 12)).toBe(0);
		// The big star reaches 30 px.
		expect(pickStar(screen, radii, 4, 125, 100)).toBe(1);
	});

	it('misses beyond the floor and ignores points behind the camera', () => {
		expect(pickStar(screen, radii, 4, 40, 40)).toBe(-1);
		expect(pickStar(screen, radii, 4, Number.NaN, 0)).toBe(-1);
		expect(pickStar(screen, radii, 1, 100, 100)).toBe(-1);
	});

	it('prefers a large near star to a tiny far one a pixel closer', () => {
		// x, y, depth: a big near star and a tiny far one; the pointer at x = 196
		// is 4 px from the big star and 3 px from the tiny one.
		const s = new Float32Array([200, 200, 20, 193, 200, 400]);
		const r = new Float32Array([30, 1]);
		expect(pickStar(s, r, 2, 196, 200, 12)).toBe(0);
		// Right on top of the tiny star, it wins.
		expect(pickStar(s, r, 2, 193, 200, 12)).toBe(1);
	});

	it('breaks a tie on depth: the nearer star wins', () => {
		const s = new Float32Array([50, 50, 300, 50, 50, 40]);
		const r = new Float32Array([5, 5]);
		expect(pickStar(s, r, 2, 52, 50)).toBe(1);
	});

	it('still prefers the closer of two stars the same size', () => {
		expect(pickStar(screen, radii, 4, 103, 100)).toBe(2);
	});
});

describe('depthOrder', () => {
	it('sorts far to near, with points behind the camera first', () => {
		const s = new Float32Array([0, 0, 10, 0, 0, 50, 0, 0, Number.NaN, 0, 0, 30]);
		const order = new Uint32Array(6).fill(99);
		depthOrder(order, s, 4);
		expect([...order.subarray(0, 4)]).toEqual([2, 1, 3, 0]);
		expect(order[4]).toBe(99);
	});
});

describe('rankLabels', () => {
	// x, y, depth per point
	const screen = new Float32Array([
		10,
		10,
		9,
		20,
		20,
		1,
		30,
		30,
		5,
		40,
		40,
		2,
		-50,
		40,
		1,
		60,
		60,
		3,
		Number.NaN,
		0,
		0
	]);
	const tiers = new Uint8Array([
		TIER_OTHER,
		TIER_OTHER,
		TIER_SELECTED,
		TIER_LIT,
		TIER_SELECTED,
		TIER_HIDDEN,
		TIER_LIT
	]);

	it('orders selected, then lit, then the rest; skips hidden and off-screen points', () => {
		const flat = new Float32Array(7);
		expect(rankLabels(screen, tiers, flat, 7, 100, 100)).toEqual([2, 3, 1, 0]);
	});

	it('ranks the resting tier by weight, nearness breaking ties', () => {
		const s = new Float32Array([10, 10, 1, 20, 20, 9, 30, 30, 5, 40, 40, 2]);
		const t = new Uint8Array([TIER_OTHER, TIER_OTHER, TIER_OTHER, TIER_LIT]);
		const w = new Float32Array([1, 8, 8, 0]);
		// Lit first whatever its weight; then 2 and 1 (weight 8, 2 nearer), then 0.
		expect(rankLabels(s, t, w, 4, 100, 100)).toEqual([3, 2, 1, 0]);
	});
});

describe('constellationEdges', () => {
	const edges = {
		a: new Int32Array([0, 1, 2, 0]),
		b: new Int32Array([1, 2, 3, 3]),
		rest: new Int32Array([3, 0])
	};

	it('draws the resting edges when nothing is lit', () => {
		expect(constellationEdges(edges.a, edges.b, edges.rest, null, null)).toEqual({
			indices: [3, 0],
			lit: false
		});
	});

	it('draws only the edges of a seed inside the lit set while something is lit', () => {
		const lit = new Uint8Array([1, 1, 0, 1]);
		const seed = new Uint8Array([1, 0, 0, 0]);
		expect(constellationEdges(edges.a, edges.b, edges.rest, lit, seed)).toEqual({
			indices: [0, 3],
			lit: true
		});
	});
});

describe('restingEdges', () => {
	it('keeps the highest-scoring eligible edges, best first, up to the limit', () => {
		const eligible = new Uint8Array([1, 0, 1, 1, 1]);
		const scores = new Float32Array([2, 99, 5, 5, 1]);
		expect([...restingEdges(eligible, scores, 3)]).toEqual([2, 3, 0]);
	});

	it('defaults to 300', () => {
		expect(REST_EDGE_LIMIT).toBe(300);
		const many = new Uint8Array(500).fill(1);
		expect(restingEdges(many, new Float32Array(500)).length).toBe(300);
	});
});

describe('viewPlanePosition', () => {
	it('returns camera-space x and y, with y down', () => {
		expect(viewPlanePosition(1, 2, 3, IDENTITY)).toEqual({ x: 1, y: -2 });
		// A view matrix translated by (-5, 1, 0).
		const view = [...IDENTITY];
		view[12] = -5;
		view[13] = 1;
		expect(viewPlanePosition(5, 0, 0, view)).toEqual({ x: 0, y: -1 });
	});
});

describe('autoRotateAllowed', () => {
	const idle = { selected: 0, idleMs: 6000, hidden: false, reducedMotion: false, pressing: false };

	it('rotates only after 5 s idle, with nothing selected, visible, motion allowed', () => {
		expect(autoRotateAllowed(idle)).toBe(true);
		expect(autoRotateAllowed({ ...idle, idleMs: 4999 })).toBe(false);
		expect(autoRotateAllowed({ ...idle, selected: 1 })).toBe(false);
		expect(autoRotateAllowed({ ...idle, hidden: true })).toBe(false);
		expect(autoRotateAllowed({ ...idle, reducedMotion: true })).toBe(false);
		expect(autoRotateAllowed({ ...idle, pressing: true })).toBe(false);
	});
});

describe('easeInOutCubic', () => {
	it('runs from 0 to 1 through the middle', () => {
		expect(easeInOutCubic(0)).toBe(0);
		expect(easeInOutCubic(0.5)).toBeCloseTo(0.5);
		expect(easeInOutCubic(1)).toBe(1);
		expect(easeInOutCubic(2)).toBe(1);
	});
});

describe('frameCloud', () => {
	it('aims at the centroid and fits the bulk, not the far outlier', () => {
		// Nineteen points at the origin and one 1000 away.
		const pts = new Float32Array(60);
		pts[57] = 1000;
		const f = frameCloud(pts, 20, 60, 1);
		expect(f.x).toBeCloseTo(50);
		expect(f.y).toBe(0);
		// The 85th-percentile point is 50 from the centroid; at a 30° half
		// angle the camera stands 100 back, not 1900.
		expect(f.distance).toBeCloseTo(100);
	});

	it('stands farther back for a narrow (portrait) view', () => {
		const pts = new Float32Array([-10, 0, 0, 10, 0, 0]);
		const wide = frameCloud(pts, 2, 50, 1.6, 1);
		const tall = frameCloud(pts, 2, 50, 0.5, 1);
		expect(wide.distance).toBeCloseTo(10 / Math.sin((25 * Math.PI) / 180));
		expect(tall.distance).toBeGreaterThan(wide.distance);
	});
});
