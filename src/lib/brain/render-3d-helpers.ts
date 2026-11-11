// Pure pieces of the 3D constellation, kept apart so they run in Node without
// WebGL: colour parsing, the light/dark decision, buffer growth, projection for
// picking and labels, label ranking and which constellation lines to draw.
import { hashID, mix32 } from './constellation-layout';
import type { LabelBoxes, LabelSpot } from './render-2d-helpers';

export const MAX_DPR = 2;
/** Resting constellation lines: the heaviest link/similar edges, at most this many. */
export const REST_EDGE_LIMIT = 300;
/** Smallest pick radius on screen, in CSS px. */
export const PICK_FLOOR_PX = 12;
export const AUTO_ROTATE_IDLE_MS = 5000;

/** Label tiers: lower is offered first. */
export const TIER_SELECTED = 0;
export const TIER_LIT = 1;
export const TIER_OTHER = 2;
export const TIER_HIDDEN = 255;

export type RGB = [number, number, number];

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const RGB_FN = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*[\d.]+%?\s*)?\)$/i;

/**
 * A CSS colour as 0–1 sRGB channels, for the forms the palette uses (hex and
 * `rgb()`, comma or space syntax; alpha is dropped). Null for anything else,
 * which the renderer resolves through the browser instead.
 */
export function parseColour(css: string): RGB | null {
	const text = css.trim();
	const hex = HEX.exec(text);
	if (hex) {
		let h = hex[1];
		if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
		const v = parseInt(h, 16);
		return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
	}
	const fn = RGB_FN.exec(text);
	if (fn) {
		const c = (s: string) => Math.min(255, Math.max(0, parseFloat(s))) / 255;
		return [c(fn[1]), c(fn[2]), c(fn[3])];
	}
	return null;
}

/** WCAG relative luminance of 0–1 sRGB channels. */
export function relativeLuminance([r, g, b]: RGB): number {
	const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
	return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** Whether a background is pale enough that stars must be drawn dark, not glowing. */
export function isLightBackground(css: string | RGB | null): boolean {
	const rgb = typeof css === 'string' ? parseColour(css) : css;
	return rgb !== null && relativeLuminance(rgb) > 0.35;
}

/** Buffer capacity for `needed` points: unchanged while it fits, doubled until it does. */
export function growCapacity(capacity: number, needed: number, floor = 256): number {
	let c = Math.max(floor, capacity);
	while (c < needed) c *= 2;
	return c;
}

/**
 * A star's intensity: brighter with more links, with a small static
 * variation per id so the sky is not uniform. In (0.3, 1].
 */
export function starBrightness(id: string, weight: number): number {
	const vary = 0.78 + 0.22 * (mix32(hashID(id) ^ 0x2545f491) / 0x100000000);
	const links = Math.min(1, Math.sqrt(Math.max(0, weight)) / 4);
	return vary * (0.62 + 0.38 * links);
}

/**
 * A sprite's on-screen size in px: world size over view depth, times the
 * camera's px per world unit at depth 1, clamped. The vertex shader uses the
 * same formula, so picking matches what is drawn.
 */
export function starPixelSize(
	worldSize: number,
	depth: number,
	pxPerUnit: number,
	minPx: number,
	maxPx: number
): number {
	const px = depth > 0 ? (worldSize * pxPerUnit) / depth : maxPx;
	return Math.min(maxPx, Math.max(minPx, px));
}

/**
 * Projects `count` xyz points through a column-major view-projection matrix
 * into screen px (y down) of a width × height view. Writes x, y and clip w
 * (the view depth) per point into `out`; a point behind the camera gets NaN.
 */
export function projectPoints(
	out: Float32Array,
	positions: Float32Array,
	count: number,
	m: ArrayLike<number>,
	width: number,
	height: number
): void {
	for (let i = 0; i < count; i++) {
		const x = positions[i * 3];
		const y = positions[i * 3 + 1];
		const z = positions[i * 3 + 2];
		const w = m[3] * x + m[7] * y + m[11] * z + m[15];
		if (w <= 1e-6) {
			out[i * 3] = Number.NaN;
			out[i * 3 + 1] = Number.NaN;
			out[i * 3 + 2] = Number.NaN;
			continue;
		}
		const cx = (m[0] * x + m[4] * y + m[8] * z + m[12]) / w;
		const cy = (m[1] * x + m[5] * y + m[9] * z + m[13]) / w;
		out[i * 3] = (cx * 0.5 + 0.5) * width;
		out[i * 3 + 1] = (0.5 - cy * 0.5) * height;
		out[i * 3 + 2] = w;
	}
}

/**
 * The projected star the pointer at (x, y) means, or -1. A star is a
 * candidate when the pointer is within its reach, `max(radius, floor)` px.
 * Candidates are scored by distance relative to reach, so a large near star
 * wins over a tiny far one a pixel closer; equal scores go to the nearer
 * star (smaller depth, the third value per point in `screen`).
 */
export function pickStar(
	screen: Float32Array,
	radii: Float32Array,
	count: number,
	x: number,
	y: number,
	floor = PICK_FLOOR_PX
): number {
	let best = -1;
	let bestScore = Infinity;
	let bestDepth = Infinity;
	for (let i = 0; i < count; i++) {
		const dx = screen[i * 3] - x;
		const dy = screen[i * 3 + 1] - y;
		const d2 = dx * dx + dy * dy;
		const reach = Math.max(radii[i], floor);
		if (!(d2 <= reach * reach)) continue;
		const score = Math.sqrt(d2) / reach;
		const depth = screen[i * 3 + 2];
		if (score < bestScore - 1e-9 || (Math.abs(score - bestScore) <= 1e-9 && depth < bestDepth)) {
			best = i;
			bestScore = score;
			bestDepth = depth;
		}
	}
	return best;
}

/**
 * Indices of projected points to offer a label, best first: by tier
 * (selected, lit, other). Inside the selected and lit tiers the nearest to
 * the camera comes first; inside the resting "other" tier the heaviest does,
 * nearness breaking ties, so labels name the brightest stars across the sky
 * instead of crowding the cluster that faces the camera. Points in
 * `TIER_HIDDEN`, behind the camera or off a width × height view are left out.
 */
export function rankLabels(
	screen: Float32Array,
	tiers: Uint8Array,
	weights: Float32Array,
	count: number,
	width: number,
	height: number,
	out: number[] = []
): number[] {
	out.length = 0;
	for (let i = 0; i < count; i++) {
		if (tiers[i] === TIER_HIDDEN) continue;
		const x = screen[i * 3];
		const y = screen[i * 3 + 1];
		if (!(x >= 0 && x <= width && y >= 0 && y <= height)) continue;
		out.push(i);
	}
	out.sort(
		(a, b) =>
			tiers[a] - tiers[b] ||
			(tiers[a] === TIER_OTHER ? weights[b] - weights[a] : 0) ||
			screen[a * 3 + 2] - screen[b * 3 + 2] ||
			a - b
	);
	return out;
}

/**
 * Writes into `order` the indices 0..count-1 sorted far to near by view depth
 * (the third value per point in `screen`), for normal blending, which has to
 * paint back to front. Points behind the camera go first. Sorts in place, so
 * it allocates nothing; meant for when the camera stops, not every frame.
 */
export function depthOrder(order: Uint32Array, screen: Float32Array, count: number): void {
	for (let i = 0; i < count; i++) order[i] = i;
	const depth = (i: number) => {
		const d = screen[i * 3 + 2];
		return Number.isNaN(d) ? Infinity : d;
	};
	order.subarray(0, count).sort((a, b) => depth(b) - depth(a) || a - b);
}

/**
 * The resting constellation: indices of the `limit` highest-scoring edges whose
 * kind counts (`eligible`), best first, ties by index. Chosen once per graph.
 */
export function restingEdges(
	eligible: Uint8Array,
	scores: Float32Array,
	limit = REST_EDGE_LIMIT
): Int32Array {
	const pool: number[] = [];
	for (let i = 0; i < eligible.length; i++) if (eligible[i]) pool.push(i);
	pool.sort((a, b) => scores[b] - scores[a] || a - b);
	return Int32Array.from(pool.slice(0, limit));
}

/**
 * Which edges the constellation draws. Nothing lit: the resting set (the
 * heaviest link/similar edges, chosen once per graph). Something lit: every
 * edge with both ends lit and at least one end a seed (selected or hovered),
 * as in the 2D view. `lit` and `seed` are per-point flags.
 */
export function constellationEdges(
	from: Int32Array,
	to: Int32Array,
	rest: Int32Array,
	lit: Uint8Array | null,
	seed: Uint8Array | null,
	count = from.length
): { indices: number[]; lit: boolean } {
	if (!lit || !seed) return { indices: Array.from(rest), lit: false };
	const indices: number[] = [];
	for (let i = 0; i < count; i++) {
		const a = from[i];
		const b = to[i];
		if (lit[a] && lit[b] && (seed[a] || seed[b])) indices.push(i);
	}
	return { indices, lit: true };
}

/**
 * A world point on the camera's view plane: camera-space x and y, y flipped to
 * point down like the 2D renderer's. `view` is the column-major view matrix.
 */
export function viewPlanePosition(
	x: number,
	y: number,
	z: number,
	view: ArrayLike<number>
): { x: number; y: number } {
	const vx = view[0] * x + view[4] * y + view[8] * z + view[12];
	const vy = view[1] * x + view[5] * y + view[9] * z + view[13];
	return { x: vx, y: vy === 0 ? 0 : -vy };
}

export type RotateState = {
	selected: number;
	idleMs: number;
	hidden: boolean;
	reducedMotion: boolean;
	pressing: boolean;
};

/** Idle auto-rotate: only with nothing selected, after 5 s idle, visible, and motion allowed. */
export function autoRotateAllowed(s: RotateState): boolean {
	return (
		s.selected === 0 &&
		s.idleMs >= AUTO_ROTATE_IDLE_MS &&
		!s.hidden &&
		!s.reducedMotion &&
		!s.pressing
	);
}

/** Idle turn: drawn at most every this many display frames... */
export const TURN_EVERY_FRAMES = 3;
/** ...and at most this many times a second, whatever the display rate. */
export const TURN_MAX_PER_S = 30;
/** Slack on the time bound, for frame timestamps that land a little early. */
const TURN_JITTER_MS = 1;
/** The idle turn stops for good (until pointer activity) after this long. */
export const AUTO_ROTATE_MAX_MS = 90_000;
/** While turning, how often the renderer checks that nothing covers the canvas. */
export const COVER_CHECK_MS = 2000;

/**
 * Whether this display frame draws the next step of the idle turn: the third
 * frame since the last step at the soonest, and never sooner than a thirtieth
 * of a second after it, so a 120 Hz display draws no more than a 90 Hz one.
 * Skipped frames turn nothing; the next step turns by the time that passed.
 */
export function turnFrameDue(framesSinceTurn: number, msSinceTurn: number): boolean {
	return (
		framesSinceTurn >= TURN_EVERY_FRAMES && msSinceTurn >= 1000 / TURN_MAX_PER_S - TURN_JITTER_MS
	);
}

export type TurnState = {
	/** How long the turn has run since the last pointer activity. */
	turnedMs: number;
	/** Whether at least half of the host is in the viewport. */
	inView: boolean;
	/** Whether the canvas is the topmost element at its centre. */
	onTop: boolean;
};

/**
 * Whether the idle turn may start or go on, beyond `autoRotateAllowed`: not
 * while the host is mostly out of the viewport or something covers the canvas
 * (a modal sheet leaves the intersection alone), and not past `maxMs` of
 * turning since the last pointer activity.
 */
export function idleTurnContinues(s: TurnState, maxMs = AUTO_ROTATE_MAX_MS): boolean {
	return s.turnedMs < maxMs && s.inView && s.onTop;
}

/** What can happen to the camera, as far as "is it still the automatic fit" goes. */
export type CameraEvent =
	| 'fresh-graph'
	| 'press'
	| 'user-orbit'
	| 'user-zoom'
	| 'centre-on'
	| 'programmatic'
	| 'idle-turn';

/**
 * Whether the camera is still the automatic fit after `event`, as the 2D
 * `nextAutoView`. A renderer starts on it and a fresh graph returns to it. A
 * real orbit or zoom, or an explicit `centreOn`, leaves it. A press alone (a
 * click on a star), the renderer's own moves and the idle turn do not.
 */
export function nextCameraAutoView(autoView: boolean, event: CameraEvent): boolean {
	switch (event) {
		case 'fresh-graph':
			return true;
		case 'user-orbit':
		case 'user-zoom':
		case 'centre-on':
			return false;
		default:
			return autoView;
	}
}

/**
 * What an OrbitControls `change` is, given how many pointers are down and
 * whether the one down has moved beyond the click slop.
 */
export function controlsChangeEvent(pointers: number, movedBeyondSlop: boolean): CameraEvent {
	if (pointers >= 2) return 'user-zoom';
	if (pointers === 1 && movedBeyondSlop) return 'user-orbit';
	return 'programmatic';
}

/**
 * Sprite size bounds in CSS px, each no larger than the driver draws a point
 * (`maxPointSize`, device px, from `ALIASED_POINT_SIZE_RANGE`) at `ratio`.
 */
export function pointSizeLimits(
	ratio: number,
	maxPointSize: number,
	minPx: number,
	maxPx: number,
	hubMaxPx: number
): { minPx: number; maxPx: number; hubMaxPx: number } {
	if (!(maxPointSize > 0) || !(ratio > 0)) return { minPx, maxPx, hubMaxPx };
	const top = maxPointSize / ratio;
	return {
		minPx: Math.min(minPx, top),
		maxPx: Math.min(maxPx, top),
		hubMaxPx: Math.min(hubMaxPx, top)
	};
}

/** Share of the points, nearest the centre first, that an automatic view frames. */
export const FRAME_SHARE = 0.95;
/** Room left around the framed points, as a factor on their radius. */
export const FRAME_MARGIN = 1.12;

function percentileOf(values: Float32Array, share: number): number {
	if (values.length === 0) return 0;
	values.sort();
	return values[Math.max(0, Math.ceil(values.length * share) - 1)];
}

/**
 * Where to aim and how far back to stand to frame the visible stars.
 * The aim is a robust centroid: the mean of the points within the
 * `share` percentile of distance from the plain mean, so a stray point does not
 * pull the view off centre. The distance fits the `share`-percentile radius
 * around that aim, times `FRAME_MARGIN`, into the narrower of the camera's two
 * angles (vertical `fovDeg`, and horizontal from `aspect`), so a portrait host
 * stands back further. The caller clamps the distance.
 */
export function frameCloud(
	positions: Float32Array,
	count: number,
	fovDeg: number,
	aspect: number,
	share = FRAME_SHARE
): { x: number; y: number; z: number; distance: number } {
	const n = Math.max(1, count);
	let x = 0;
	let y = 0;
	let z = 0;
	for (let i = 0; i < count; i++) {
		x += positions[i * 3];
		y += positions[i * 3 + 1];
		z += positions[i * 3 + 2];
	}
	x /= n;
	y /= n;
	z /= n;
	const d = new Float32Array(count);
	const dist = (i: number, cx: number, cy: number, cz: number) =>
		Math.hypot(positions[i * 3] - cx, positions[i * 3 + 1] - cy, positions[i * 3 + 2] - cz);
	for (let i = 0; i < count; i++) d[i] = dist(i, x, y, z);
	const cut = percentileOf(d.slice(), share);
	// One trimming pass: re-centre on the points inside the cut.
	let rx = 0;
	let ry = 0;
	let rz = 0;
	let k = 0;
	for (let i = 0; i < count; i++) {
		if (d[i] > cut) continue;
		rx += positions[i * 3];
		ry += positions[i * 3 + 1];
		rz += positions[i * 3 + 2];
		k++;
	}
	if (k > 0) {
		x = rx / k;
		y = ry / k;
		z = rz / k;
	}
	for (let i = 0; i < count; i++) d[i] = dist(i, x, y, z);
	const r = percentileOf(d, share);
	const vHalf = (fovDeg * Math.PI) / 360;
	const hHalf = Math.atan(Math.tan(vHalf) * Math.max(1e-3, aspect));
	return { x, y, z, distance: (r * FRAME_MARGIN) / Math.sin(Math.min(vHalf, hHalf)) };
}

/** Closest an automatic fit stands, so a two-point graph is not blown up. */
export const MIN_FIT_DISTANCE = 140;
/** Farthest the user may zoom out (unless an automatic fit stood farther). */
export const MAX_DISTANCE = 600;
/**
 * Farthest an automatic fit stands: well inside the far sky (radius 1,800),
 * and enough for a radius-100 cloud to fit a host down to an aspect of about
 * 0.16. A tall, narrow host needs more than `MAX_DISTANCE` (967 at 0.25).
 */
export const MAX_FIT_DISTANCE = 1500;

/**
 * How far an automatic fit stands from its aim, given `frameCloud`'s distance,
 * and how far the controls then let the user zoom out: `MAX_DISTANCE`, or the
 * fit's own distance when that is farther, so the user can always zoom back
 * out to the automatic view.
 */
export function automaticFit(distance: number): { distance: number; maxDistance: number } {
	const d = Math.min(MAX_FIT_DISTANCE, Math.max(MIN_FIT_DISTANCE, distance));
	return { distance: d, maxDistance: Math.max(MAX_DISTANCE, d) };
}

export function easeInOutCubic(t: number): number {
	if (t <= 0) return 0;
	if (t >= 1) return 1;
	return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Places a label without overlap. The first free spot of `spots` wins. When
 * none is free, a label that must show (a selected point's) takes the first
 * spot moved down a row at a time until it is clear, up to `tries` rows, and
 * failing that the first spot as is; any other label is dropped (null), so the
 * higher-ranked label already placed keeps its place. `out` receives the
 * chosen box.
 */
export function placeClear(
	boxes: LabelBoxes,
	spots: LabelSpot[],
	mustShow: boolean,
	out: LabelSpot,
	tries = 6
): LabelSpot | null {
	for (let i = 0; i < spots.length; i++) {
		const s = spots[i];
		if (boxes.free(s.x0, s.y0, s.x1, s.y1)) return claim(boxes, s, 0, out);
	}
	if (!mustShow || spots.length === 0) return null;
	const first = spots[0];
	const row = first.y1 - first.y0 + 1;
	for (let k = 1; k <= tries; k++) {
		const dy = row * k;
		if (boxes.free(first.x0, first.y0 + dy, first.x1, first.y1 + dy))
			return claim(boxes, first, dy, out);
	}
	return claim(boxes, first, 0, out);
}

function claim(boxes: LabelBoxes, s: LabelSpot, dy: number, out: LabelSpot): LabelSpot {
	out.x0 = s.x0;
	out.y0 = s.y0 + dy;
	out.x1 = s.x1;
	out.y1 = s.y1 + dy;
	out.tx = s.tx;
	out.ty = s.ty + dy;
	boxes.occupy(out.x0, out.y0, out.x1, out.y1);
	return out;
}

/**
 * The spots of `spots` that lie wholly inside a width × height view, copied
 * into `out` (reused). When none does and the label must show, the first spot
 * is slid into the view instead, so a selected point's name is never cut off
 * at the edge. Returns `out`.
 */
export function spotsInView(
	spots: LabelSpot[],
	width: number,
	height: number,
	mustShow: boolean,
	out: LabelSpot[]
): LabelSpot[] {
	out.length = 0;
	for (const s of spots) if (s.x0 >= 0 && s.y0 >= 0 && s.x1 <= width && s.y1 <= height) out.push(s);
	if (out.length > 0 || !mustShow || spots.length === 0) return out;
	const s = spots[0];
	const dx = s.x0 < 0 ? -s.x0 : s.x1 > width ? width - s.x1 : 0;
	const dy = s.y0 < 0 ? -s.y0 : s.y1 > height ? height - s.y1 : 0;
	out.push({
		x0: s.x0 + dx,
		y0: s.y0 + dy,
		x1: s.x1 + dx,
		y1: s.y1 + dy,
		tx: s.tx + dx,
		ty: s.ty + dy
	});
	return out;
}

/** How many labels a view of this size can carry without crowding: 8 to 24. */
export function labelQuota(width: number, height: number, max = 24): number {
	return Math.max(8, Math.min(max, Math.round((width * height) / 14000)));
}
