import { describe, expect, it } from 'vitest';
import { LabelBoxes, labelSpots } from './render-2d-helpers';
import {
	autoRotateAllowed,
	automaticFit,
	controlsChangeEvent,
	idleTurnContinues,
	nextCameraAutoView,
	pointSizeLimits,
	turnFrameDue,
	constellationEdges,
	depthOrder,
	easeInOutCubic,
	frameCloud,
	FRAME_MARGIN,
	growCapacity,
	isLightBackground,
	MAX_DISTANCE,
	parseColour,
	labelQuota,
	placeClear,
	spotsInView,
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
		expect(Array.from(out.slice(0, 3))).toEqual([100, 50, 1]);
		expect(Array.from(out.slice(3, 6))).toEqual([200, 0, 1]);
		expect(Array.from(out.slice(6, 9))).toEqual([0, 100, 1]);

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

describe('nextCameraAutoView', () => {
	it('starts true again with a fresh graph', () => {
		expect(nextCameraAutoView(false, 'fresh-graph')).toBe(true);
	});

	it('survives a press alone, programmatic moves and the idle turn', () => {
		expect(nextCameraAutoView(true, 'press')).toBe(true);
		expect(nextCameraAutoView(true, 'programmatic')).toBe(true);
		expect(nextCameraAutoView(true, 'idle-turn')).toBe(true);
		expect(nextCameraAutoView(false, 'press')).toBe(false);
	});

	it('ends with a real orbit, a zoom or an explicit centreOn', () => {
		expect(nextCameraAutoView(true, 'user-orbit')).toBe(false);
		expect(nextCameraAutoView(true, 'user-zoom')).toBe(false);
		expect(nextCameraAutoView(true, 'centre-on')).toBe(false);
	});
});

describe('controlsChangeEvent', () => {
	it('is the user only for a drag beyond the click slop, or two pointers', () => {
		// A click: the pointer is down but has not left the slop.
		expect(controlsChangeEvent(1, false)).toBe('programmatic');
		expect(controlsChangeEvent(1, true)).toBe('user-orbit');
		expect(controlsChangeEvent(2, false)).toBe('user-zoom');
		// The damped glide after release, a fit, an ease, the idle turn.
		expect(controlsChangeEvent(0, false)).toBe('programmatic');
		expect(controlsChangeEvent(0, true)).toBe('programmatic');
	});
});

describe('turnFrameDue', () => {
	/** Draws in one second of a display at `hz`, frame by frame. */
	const drawsPerSecond = (hz: number) => {
		let draws = 0;
		let frames = 0;
		let last = 0;
		for (let f = 1; f <= hz; f++) {
			const now = (f * 1000) / hz;
			frames++;
			if (turnFrameDue(frames, now - last)) {
				draws++;
				frames = 0;
				last = now;
			}
		}
		return draws;
	};

	it('draws every third frame at 60 Hz and never more than 30 a second', () => {
		expect(drawsPerSecond(60)).toBe(20);
		for (const hz of [90, 120, 144, 240]) expect(drawsPerSecond(hz)).toBeLessThanOrEqual(30);
		expect(drawsPerSecond(120)).toBeGreaterThanOrEqual(24);
	});

	it('waits for both the third frame and the time', () => {
		expect(turnFrameDue(2, 100)).toBe(false);
		expect(turnFrameDue(3, 25)).toBe(false);
		expect(turnFrameDue(3, 50)).toBe(true);
	});
});

describe('idleTurnContinues', () => {
	const on = { turnedMs: 0, inView: true, onTop: true };

	it('turns while the host is in view, uncovered, and for at most 90 s', () => {
		expect(idleTurnContinues(on)).toBe(true);
		expect(idleTurnContinues({ ...on, inView: false })).toBe(false);
		expect(idleTurnContinues({ ...on, onTop: false })).toBe(false);
		expect(idleTurnContinues({ ...on, turnedMs: 89_999 })).toBe(true);
		expect(idleTurnContinues({ ...on, turnedMs: 90_000 })).toBe(false);
		expect(idleTurnContinues({ ...on, turnedMs: 500 }, 400)).toBe(false);
	});
});

describe('pointSizeLimits', () => {
	it('keeps every sprite bound within what the driver draws', () => {
		// A driver that draws points up to 64 device px, at a pixel ratio of 2.
		expect(pointSizeLimits(2, 64, 5, 58, 15)).toEqual({ minPx: 5, maxPx: 32, hubMaxPx: 15 });
		expect(pointSizeLimits(2, 8, 5, 58, 15)).toEqual({ minPx: 4, maxPx: 4, hubMaxPx: 4 });
	});

	it('leaves the bounds alone on a driver with room, or one that does not say', () => {
		expect(pointSizeLimits(2, 1024, 5, 58, 15)).toEqual({ minPx: 5, maxPx: 58, hubMaxPx: 15 });
		expect(pointSizeLimits(1, Number.NaN, 5, 58, 15)).toEqual({
			minPx: 5,
			maxPx: 58,
			hubMaxPx: 15
		});
		expect(pointSizeLimits(1, 0, 5, 58, 15)).toEqual({ minPx: 5, maxPx: 58, hubMaxPx: 15 });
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
	it('aims at a robust centroid and fits the 95th-percentile radius, not a stray point', () => {
		// Thirty-nine points on a ring of radius 10 round (5, 0, 0), and one 1000 away.
		const pts: number[] = [];
		for (let i = 0; i < 39; i++) {
			const a = (i / 39) * Math.PI * 2;
			pts.push(5 + Math.cos(a) * 10, Math.sin(a) * 10, 0);
		}
		pts.push(1000, 0, 0);
		const f = frameCloud(new Float32Array(pts), 40, 60, 1);
		expect(f.x).toBeCloseTo(5, 3);
		expect(f.y).toBeCloseTo(0, 3);
		// Radius 10 with the margin, at a 30° half angle.
		expect(f.distance).toBeCloseTo((10 * FRAME_MARGIN) / 0.5, 2);
	});

	it('stands farther back for a narrow (portrait) view', () => {
		const pts = new Float32Array([-10, 0, 0, 10, 0, 0]);
		const wide = frameCloud(pts, 2, 50, 1.6);
		const tall = frameCloud(pts, 2, 50, 0.5);
		expect(wide.distance).toBeCloseTo((10 * FRAME_MARGIN) / Math.sin((25 * Math.PI) / 180));
		expect(tall.distance).toBeGreaterThan(wide.distance);
	});
});

describe('automaticFit', () => {
	// 200 points on a sphere of radius 100 round the origin: the
	// 95th-percentile radius is exactly 100.
	const sphere = new Float32Array(600);
	for (let i = 0; i < 200; i++) {
		const y = 1 - (2 * (i + 0.5)) / 200;
		const r = Math.sqrt(1 - y * y);
		const a = i * Math.PI * (3 - Math.sqrt(5));
		sphere.set([Math.cos(a) * r * 100, y * 100, Math.sin(a) * r * 100], i * 3);
	}
	const FOV = 50;

	for (const aspect of [0.25, 0.46, 1, 2.4]) {
		it(`fits the whole 95th-percentile sphere at aspect ${aspect}, and lets the user zoom back out to it`, () => {
			const f = frameCloud(sphere, 200, FOV, aspect);
			const fit = automaticFit(f.distance);
			const vHalf = (FOV * Math.PI) / 360;
			const hHalf = Math.atan(Math.tan(vHalf) * aspect);
			// The sphere's angular radius from the camera fits the narrower half-angle.
			expect(Math.asin(100 / fit.distance)).toBeLessThanOrEqual(Math.min(vHalf, hHalf) + 1e-9);
			expect(fit.distance).toBeCloseTo(f.distance, 6);
			expect(fit.maxDistance).toBeGreaterThanOrEqual(fit.distance);
			expect(fit.maxDistance).toBeGreaterThanOrEqual(MAX_DISTANCE);
		});
	}

	it('keeps a tiny graph at a comfortable distance and the user zoom-out limit at 600', () => {
		expect(automaticFit(10).distance).toBe(140);
		expect(automaticFit(10).maxDistance).toBe(600);
		expect(automaticFit(450).maxDistance).toBe(600);
	});
});

describe('placeClear', () => {
	const out = () => ({ x0: 0, y0: 0, x1: 0, y1: 0, tx: 0, ty: 0 });

	it('takes the first free spot', () => {
		const boxes = new LabelBoxes();
		const at = placeClear(boxes, labelSpots(100, 100, 5, 40, 11), false, out());
		expect(at?.y0).toBeGreaterThan(100);
	});

	it('drops a lower-ranked label that would overlap one already placed', () => {
		const boxes = new LabelBoxes();
		boxes.occupy(0, 0, 400, 400);
		expect(placeClear(boxes, labelSpots(100, 100, 5, 40, 11), false, out())).toBeNull();
	});

	it('moves a selected label down until it is clear', () => {
		const boxes = new LabelBoxes();
		const spots = labelSpots(100, 100, 5, 40, 11);
		// Block all three spots and the first row below the first spot.
		for (const s of spots) boxes.occupy(s.x0, s.y0, s.x1, s.y1);
		const row = spots[0].y1 - spots[0].y0 + 1;
		boxes.occupy(spots[0].x0, spots[0].y0 + row, spots[0].x1, spots[0].y1 + row);
		const at = placeClear(boxes, spots, true, out());
		expect(at?.y0).toBeCloseTo(spots[0].y0 + 2 * row);
		expect(boxes.free(at!.x0, at!.y0, at!.x1, at!.y1)).toBe(false);
	});
});

describe('spotsInView and labelQuota', () => {
	it('keeps only spots wholly inside the view', () => {
		const spots = labelSpots(5, 50, 4, 60, 11);
		const out = spotsInView(spots, 200, 100, false, []);
		// Below and above overflow to the left; the right-hand spot fits.
		expect(out.length).toBe(1);
		expect(out[0]).toBe(spots[2]);
	});

	it('slides a must-show label into view when no spot fits', () => {
		const spots = labelSpots(198, 50, 4, 60, 11);
		expect(spotsInView(spots, 200, 100, false, []).length).toBe(0);
		const [s] = spotsInView(spots, 200, 100, true, []);
		expect(s.x1).toBeLessThanOrEqual(200);
		expect(s.x0).toBeGreaterThanOrEqual(0);
	});

	it('gives a phone-sized view fewer labels than a desktop one', () => {
		expect(labelQuota(1136, 776)).toBe(24);
		expect(labelQuota(358, 650)).toBeLessThan(24);
		expect(labelQuota(100, 100)).toBe(8);
	});
});
