// Pure pieces of the 2D renderer, kept apart so they run in Node without a canvas.
import { quadtree, type Quadtree, type QuadtreeLeaf } from 'd3-quadtree';
import { HUB_KINDS, type BrainNode } from './brain-api';
import { hashID, mix32 } from './id-hash';

/** Largest radius `nodeRadius` can return; bounds the hit-test search. */
export const MAX_RADIUS = 12;
export const LABEL_MAX_CHARS = 28;
/** A graph this small labels every point from zoom 0.5: there is room, and few points to read. */
export const SMALL_GRAPH = 80;

export function nodeRadius(node: Pick<BrainNode, 'kind' | 'weight'>): number {
	const root = Math.sqrt(Math.max(0, node.weight));
	return HUB_KINDS.includes(node.kind) ? 3 + Math.min(6, root) : 4 + Math.min(8, root * 1.6);
}

/**
 * The weight a point needs to be among the heaviest tenth (ties included).
 * Never below 1, so a graph of weightless points has no "top tenth".
 */
export function topTenthWeight(weights: number[]): number {
	if (weights.length === 0) return 1;
	const sorted = [...weights].sort((a, b) => b - a);
	return Math.max(1, sorted[Math.ceil(sorted.length / 10) - 1]);
}

/**
 * Whether a point's label is drawn at this zoom. `topTenth` is
 * `topTenthWeight` of the visible points; `isLit` is true when the point is
 * lit or selected; `small` is true when the visible graph has at most
 * `SMALL_GRAPH` points.
 */
function visibleAt(
	weight: number,
	zoom: number,
	topTenth: number,
	isLit: boolean,
	small: boolean
): boolean {
	if (isLit || zoom >= 1.6) return true;
	if (small && zoom >= 0.5) return true;
	return zoom >= 0.9 && weight >= topTenth;
}

/**
 * Whether a point that is not selected is offered a label: while something is
 * lit, only lit points are; otherwise every point from zoom 1.6, every point
 * of a small graph from zoom 0.5, and the heaviest tenth from zoom 0.9. Takes
 * plain values so the renderer can call it per point without allocating.
 */
export function offerLabel(
	id: string,
	weight: number,
	lit: Set<string> | null,
	zoom: number,
	topTenth: number,
	small: boolean
): boolean {
	return lit ? lit.has(id) : visibleAt(weight, zoom, topTenth, false, small);
}

/**
 * Whether incoming ids make a fresh graph (laid out from scratch at alpha 1)
 * rather than an update of the current one. An empty graph is never fresh:
 * it would otherwise forget every remembered position.
 */
export function isFreshGraph(ids: Iterable<string>, known: (id: string) => boolean): boolean {
	let any = false;
	for (const id of ids) {
		if (known(id)) return false;
		any = true;
	}
	return any;
}

/** A stable value in [-0.5, 0.5) per id and axis. */
function jitter(id: string, axis: number): number {
	return mix32(hashID(id) + Math.imul(axis + 1, 0x9e3779b9)) / 0x100000000 - 0.5;
}

/**
 * Where a point new to a shown graph starts: the mean of its `n` placed
 * neighbours (coordinates summed in `sx`, `sy`) a little apart from them, or
 * near the centre when it has none. The offset is hashed from the id, as the
 * 3D layout does, so the same filter toggle gives the same picture.
 */
export function startPosition(
	id: string,
	sx: number,
	sy: number,
	n: number
): { x: number; y: number } {
	const spread = n > 0 ? 8 : 30;
	return {
		x: (n > 0 ? sx / n : 0) + jitter(id, 0) * spread,
		y: (n > 0 ? sy / n : 0) + jitter(id, 1) * spread
	};
}

/** Under reduced motion the layout runs in slices of about this long, one per frame. */
export const SETTLE_SLICE_MS = 8;
/** Most ticks a reduced-motion settle runs. */
export const SETTLE_MAX_TICKS = 1000;

export type SettleSlice = {
	/** The simulation's alpha now. */
	alpha: number;
	/** Ticks run since the settle began. */
	ticks: number;
	/** Ticks run in this frame's slice so far, and how long they took. */
	sliceTicks: number;
	sliceMs: number;
	/** How long the last tick took, the estimate for the next one. */
	lastTickMs: number;
};

/**
 * The next step of a reduced-motion settle: run another tick in this frame,
 * yield to the next frame, or stop because the layout has settled (alpha
 * below `settleAlpha`) or hit `maxTicks`. A frame always runs one tick, so a
 * slow one still makes progress; it runs another only while the last tick's
 * time still fits in `budgetMs`, so the main thread is never held for long.
 */
export function settleSliceAction(
	s: SettleSlice,
	settleAlpha: number,
	budgetMs = SETTLE_SLICE_MS,
	maxTicks = SETTLE_MAX_TICKS
): 'tick' | 'yield' | 'done' {
	if (!(s.alpha >= settleAlpha) || s.ticks >= maxTicks) return 'done';
	if (s.sliceTicks === 0) return 'tick';
	return s.sliceMs + s.lastTickMs <= budgetMs ? 'tick' : 'yield';
}

/** How far the first-layout fit may zoom in: a small graph may fill the canvas. */
export function fitZoomCap(pointCount: number): number {
	return pointCount <= SMALL_GRAPH ? 2.2 : 1;
}

/**
 * Whether labels keep off every point and ring. A small graph has the room;
 * a large one would lose most of its labels, so there labels keep off only hub
 * rings and selected points and may sit over ordinary points (the plate keeps
 * them readable).
 */
export function labelsAvoidEveryPoint(pointCount: number): boolean {
	return pointCount <= SMALL_GRAPH;
}

/** Share of the smaller canvas side left clear around a fitted graph, on each side. */
export const FIT_MARGIN = 0.12;

/**
 * The view transform that frames `bounds` (world units, padded by `pad`) in a
 * width × height canvas, leaving `FIT_MARGIN` clear, at a zoom between
 * `minZoom` and `cap`.
 */
export function fitView(
	bounds: { minX: number; minY: number; maxX: number; maxY: number },
	width: number,
	height: number,
	cap: number,
	pad: number,
	minZoom: number
): { k: number; x: number; y: number } {
	const margin = FIT_MARGIN * Math.min(width, height);
	const w = Math.max(1, width - 2 * margin);
	const h = Math.max(1, height - 2 * margin);
	const bw = bounds.maxX - bounds.minX + 2 * pad;
	const bh = bounds.maxY - bounds.minY + 2 * pad;
	const k = Math.max(minZoom, Math.min(cap, w / bw, h / bh));
	return {
		k,
		x: width / 2 - ((bounds.minX + bounds.maxX) / 2) * k,
		y: height / 2 - ((bounds.minY + bounds.maxY) / 2) * k
	};
}

/**
 * The view after the canvas changes from oldW × oldH to newW × newH (CSS px):
 * the world point that was at the centre stays at the centre, at the same
 * scale. A side panel docking beside the canvas then takes its width from
 * both sides of the graph instead of hiding the right-hand part.
 */
export function recentreOnResize(
	t: { k: number; x: number; y: number },
	oldW: number,
	oldH: number,
	newW: number,
	newH: number
): { k: number; x: number; y: number } {
	return { k: t.k, x: t.x + (newW - oldW) / 2, y: t.y + (newH - oldH) / 2 };
}

/** What can happen to the view, as far as "is it still the automatic fit" goes. */
export type ViewEvent = 'fresh-graph' | 'user-zoom' | 'user-pan' | 'centre-on' | 'point-drag';

/**
 * Whether the view is still the automatic fit after `event`. A renderer starts
 * on it, and a fresh graph returns to it. The user zooming or panning, or an
 * explicit `centreOn`, leaves it for good. Dragging a point does not: the view
 * itself did not move.
 */
export function nextAutoView(autoView: boolean, event: ViewEvent): boolean {
	switch (event) {
		case 'fresh-graph':
			return true;
		case 'point-drag':
			return autoView;
		default:
			return false;
	}
}

/**
 * What a host resize does to the view: refit the whole graph while the view is
 * still the automatic fit, otherwise keep the centre (`recentreOnResize`). The
 * camera never moves under a point being dragged.
 */
export function resizeAction(autoView: boolean, dragging: boolean): 'refit' | 'recentre' {
	return autoView && !dragging ? 'refit' : 'recentre';
}

export type HitPoint = { id: string; x: number; y: number; r: number };

export function buildHitTree(points: HitPoint[]): Quadtree<HitPoint> {
	return quadtree(
		points,
		(p) => p.x,
		(p) => p.y
	);
}

/**
 * The nearest point whose hit radius, `max(radius, 10 / zoom)`, covers the
 * graph-space position (x, y), or null. The floor keeps points easy to pick
 * when zoomed out, where they are only a pixel or two across.
 */
export function hitTest(
	tree: Quadtree<HitPoint>,
	x: number,
	y: number,
	zoom: number
): string | null {
	const floor = 10 / zoom;
	const reach = Math.max(MAX_RADIUS, floor);
	let best: string | null = null;
	let bestD2 = Infinity;
	tree.visit((node, x0, y0, x1, y1) => {
		if (!node.length) {
			for (let leaf = node as QuadtreeLeaf<HitPoint> | undefined; leaf; leaf = leaf.next) {
				const p = leaf.data;
				const dx = p.x - x;
				const dy = p.y - y;
				const d2 = dx * dx + dy * dy;
				const hit = Math.max(p.r, floor);
				if (d2 <= hit * hit && d2 < bestD2) {
					best = p.id;
					bestD2 = d2;
				}
			}
			return false;
		}
		// Skip quadrants entirely out of reach.
		return x0 > x + reach || x1 < x - reach || y0 > y + reach || y1 < y - reach;
	});
	return best;
}

/**
 * Screen boxes of the labels drawn this frame, bucketed on a coarse grid so a
 * new label is checked only against its neighbours.
 */
export class LabelBoxes {
	private static readonly CELL = 64;
	/**
	 * Grid cell -> [count, offset, offset, ...] into `coords`. `clear` resets
	 * the counts rather than the arrays, so their storage survives a frame.
	 */
	private cells = new Map<number, number[]>();
	/** Claimed boxes as flat x0, y0, x1, y1 runs, reused across `clear`. */
	private coords: number[] = [];
	private used = 0;

	/** Forgets every box but keeps the storage, so a renderer can reuse one per frame. */
	clear(): void {
		this.cells.forEach(resetCount);
		this.used = 0;
	}

	/** Whether the box overlaps nothing claimed so far. */
	free(x0: number, y0: number, x1: number, y1: number): boolean {
		const c = LabelBoxes.CELL;
		const o = this.coords;
		for (let cx = Math.floor(x0 / c); cx <= Math.floor(x1 / c); cx++)
			for (let cy = Math.floor(y0 / c); cy <= Math.floor(y1 / c); cy++) {
				const list = this.cells.get(cx * 100003 + cy);
				if (!list) continue;
				for (let i = 1; i <= list[0]; i++) {
					const at = list[i];
					if (x0 < o[at + 2] && x1 > o[at] && y0 < o[at + 3] && y1 > o[at + 1]) return false;
				}
			}
		return true;
	}

	/** Claims the box without checking: a placed label, or a point's circle. */
	occupy(x0: number, y0: number, x1: number, y1: number): void {
		const c = LabelBoxes.CELL;
		const at = this.used * 4;
		this.used++;
		const o = this.coords;
		o[at] = x0;
		o[at + 1] = y0;
		o[at + 2] = x1;
		o[at + 3] = y1;
		for (let cx = Math.floor(x0 / c); cx <= Math.floor(x1 / c); cx++)
			for (let cy = Math.floor(y0 / c); cy <= Math.floor(y1 / c); cy++) {
				const key = cx * 100003 + cy;
				const list = this.cells.get(key);
				if (!list) {
					this.cells.set(key, [1, at]);
					continue;
				}
				const n = list[0] + 1;
				list[n] = at;
				list[0] = n;
			}
	}

	/**
	 * Claims the box unless it overlaps one already claimed; `force` claims it
	 * regardless (selected points always get their label). Returns whether it
	 * was placed.
	 */
	place(x0: number, y0: number, x1: number, y1: number, force = false): boolean {
		if (!force && !this.free(x0, y0, x1, y1)) return false;
		this.occupy(x0, y0, x1, y1);
		return true;
	}
}

function resetCount(list: number[]): void {
	list[0] = 0;
}

/** A label box in screen px, and where its centred, top-aligned text goes. */
export type LabelSpot = { x0: number; y0: number; x1: number; y1: number; tx: number; ty: number };

/**
 * Where a label may sit around a point at screen (cx, cy) of screen radius r,
 * in the order tried: below, above, then to the right. No spot touches the
 * point's own circle. Each box pads the text 2 px either side.
 */
export function labelSpots(
	cx: number,
	cy: number,
	r: number,
	textWidth: number,
	fontPx: number
): LabelSpot[] {
	return labelSpotsInto([], cx, cy, r, textWidth, fontPx);
}

/**
 * `labelSpots`, written into `out` (three spots, created on first use and
 * then overwritten in place) so the renderer allocates nothing per label.
 */
export function labelSpotsInto(
	out: LabelSpot[],
	cx: number,
	cy: number,
	r: number,
	textWidth: number,
	fontPx: number
): LabelSpot[] {
	const half = textWidth / 2 + 2;
	const h = fontPx + 3;
	setSpot(out, 0, cx - half, cy + r + 2.5, half, h);
	setSpot(out, 1, cx - half, cy - r - 2.5 - h, half, h);
	setSpot(out, 2, cx + r + 4, cy - h / 2, half, h);
	out.length = 3;
	return out;
}

function setSpot(out: LabelSpot[], i: number, x0: number, y0: number, half: number, h: number) {
	const s = out[i] ?? (out[i] = { x0: 0, y0: 0, x1: 0, y1: 0, tx: 0, ty: 0 });
	s.x0 = x0;
	s.y0 = y0;
	s.x1 = x0 + half * 2;
	s.y1 = y0 + h;
	s.tx = x0 + half;
	s.ty = y0 + 1;
}

/**
 * Whether a point and every spot its label could take lie off a width × height
 * canvas. Plain arithmetic over the union of the spots, so it errs towards
 * "maybe visible"; the renderer uses it to drop off-screen candidates before
 * touching any storage.
 */
export function labelOffscreen(
	cx: number,
	cy: number,
	r: number,
	textWidth: number,
	fontPx: number,
	width: number,
	height: number
): boolean {
	const half = textWidth / 2 + 2;
	const h = fontPx + 3;
	const left = cx - half;
	const right = cx + r + 4 + half * 2;
	const top = cy - r - 2.5 - h;
	const bottom = cy + r + 2.5 + h;
	return right <= 0 || left >= width || bottom <= 0 || top >= height;
}

/**
 * Claims the first spot that is free and returns it. When none is, a forced
 * label takes the first spot anyway and any other label is skipped (null).
 */
export function placeLabel(
	boxes: LabelBoxes,
	spots: LabelSpot[],
	force: boolean,
	count = spots.length
): LabelSpot | null {
	for (let i = 0; i < count; i++) {
		const s = spots[i];
		if (boxes.free(s.x0, s.y0, s.x1, s.y1)) {
			boxes.occupy(s.x0, s.y0, s.x1, s.y1);
			return s;
		}
	}
	if (!force || count === 0) return null;
	const s = spots[0];
	boxes.occupy(s.x0, s.y0, s.x1, s.y1);
	return s;
}

export function truncateLabel(label: string, max = LABEL_MAX_CHARS): string {
	// By code point, so a surrogate pair is never cut in half.
	const chars = Array.from(label);
	return chars.length <= max ? label : chars.slice(0, max).join('').trimEnd() + '…';
}
