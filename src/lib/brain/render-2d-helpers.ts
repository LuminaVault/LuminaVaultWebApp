// Pure pieces of the 2D renderer, kept apart so they run in Node without a canvas.
import { quadtree, type Quadtree, type QuadtreeLeaf } from 'd3-quadtree';
import { HUB_KINDS, type BrainNode } from './brain-api';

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
 * Whether a point's label is drawn. `topTenth` is `topTenthWeight` of the
 * visible points; `isLit` is true when the point is lit or selected; `small`
 * is true when the visible graph has at most `SMALL_GRAPH` points.
 */
export function labelVisible(
	node: Pick<BrainNode, 'weight'>,
	zoom: number,
	topTenth: number,
	isLit: boolean,
	small = false
): boolean {
	if (isLit || zoom >= 1.6) return true;
	if (small && zoom >= 0.5) return true;
	return zoom >= 0.9 && node.weight >= topTenth;
}

/**
 * Points in the order their labels are tried, each with whether it is forced
 * (drawn even over another label). Selected points come first and forced;
 * while something is lit only lit points follow, otherwise the points
 * `labelVisible` lets through at this zoom. `byWeight` is heaviest first, and
 * the caller stops once it has drawn its quota.
 */
export function* labelCandidates<T extends { id: string }>(
	byWeight: T[],
	weightOf: (item: T) => number,
	selected: Set<string>,
	lit: Set<string> | null,
	zoom: number,
	topTenth: number,
	small = false
): Generator<[T, boolean]> {
	if (selected.size > 0) for (const p of byWeight) if (selected.has(p.id)) yield [p, true];
	for (const p of byWeight) {
		if (selected.has(p.id)) continue;
		const visible = lit
			? lit.has(p.id)
			: labelVisible({ weight: weightOf(p) }, zoom, topTenth, false, small);
		if (visible) {
			yield [p, false];
		}
	}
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
	private cells = new Map<number, number[][]>();

	/** Whether the box overlaps nothing claimed so far. */
	free(x0: number, y0: number, x1: number, y1: number): boolean {
		const c = LabelBoxes.CELL;
		for (let cx = Math.floor(x0 / c); cx <= Math.floor(x1 / c); cx++)
			for (let cy = Math.floor(y0 / c); cy <= Math.floor(y1 / c); cy++)
				for (const o of this.cells.get(cx * 100003 + cy) ?? [])
					if (x0 < o[2] && x1 > o[0] && y0 < o[3] && y1 > o[1]) return false;
		return true;
	}

	/** Claims the box without checking: a placed label, or a point's circle. */
	occupy(x0: number, y0: number, x1: number, y1: number): void {
		const c = LabelBoxes.CELL;
		const box = [x0, y0, x1, y1];
		for (let cx = Math.floor(x0 / c); cx <= Math.floor(x1 / c); cx++)
			for (let cy = Math.floor(y0 / c); cy <= Math.floor(y1 / c); cy++) {
				const key = cx * 100003 + cy;
				const list = this.cells.get(key);
				if (list) list.push(box);
				else this.cells.set(key, [box]);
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
	const half = textWidth / 2 + 2;
	const h = fontPx + 3;
	const spot = (x0: number, y0: number): LabelSpot => ({
		x0,
		y0,
		x1: x0 + half * 2,
		y1: y0 + h,
		tx: x0 + half,
		ty: y0 + 1
	});
	return [
		spot(cx - half, cy + r + 2.5),
		spot(cx - half, cy - r - 2.5 - h),
		spot(cx + r + 4, cy - h / 2)
	];
}

/**
 * Claims the first spot that is free and returns it. When none is, a forced
 * label takes the first spot anyway and any other label is skipped (null).
 */
export function placeLabel(
	boxes: LabelBoxes,
	spots: LabelSpot[],
	force: boolean
): LabelSpot | null {
	for (const s of spots) {
		if (boxes.free(s.x0, s.y0, s.x1, s.y1)) {
			boxes.occupy(s.x0, s.y0, s.x1, s.y1);
			return s;
		}
	}
	if (!force || spots.length === 0) return null;
	const s = spots[0];
	boxes.occupy(s.x0, s.y0, s.x1, s.y1);
	return s;
}

export function truncateLabel(label: string, max = LABEL_MAX_CHARS): string {
	const chars = [...label];
	return chars.length <= max ? label : chars.slice(0, max).join('').trimEnd() + '…';
}
