// Pure pieces of the 2D renderer, kept apart so they run in Node without a canvas.
import { quadtree, type Quadtree, type QuadtreeLeaf } from 'd3-quadtree';
import { HUB_KINDS, type BrainNode } from './brain-api';

/** Largest radius `nodeRadius` can return; bounds the hit-test search. */
export const MAX_RADIUS = 12;
export const LABEL_MAX_CHARS = 28;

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
 * visible points; `isLit` is true when the point is lit or selected.
 */
export function labelVisible(
	node: Pick<BrainNode, 'weight'>,
	zoom: number,
	topTenth: number,
	isLit: boolean
): boolean {
	if (isLit || zoom >= 1.6) return true;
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
	topTenth: number
): Generator<[T, boolean]> {
	if (selected.size > 0) for (const p of byWeight) if (selected.has(p.id)) yield [p, true];
	for (const p of byWeight) {
		if (selected.has(p.id)) continue;
		if (lit ? lit.has(p.id) : labelVisible({ weight: weightOf(p) }, zoom, topTenth, false)) {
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

	/**
	 * Claims the box unless it overlaps one already placed; `force` claims it
	 * regardless (selected points always get their label). Returns whether it
	 * was placed.
	 */
	place(x0: number, y0: number, x1: number, y1: number, force = false): boolean {
		const c = LabelBoxes.CELL;
		const cx0 = Math.floor(x0 / c);
		const cx1 = Math.floor(x1 / c);
		const cy0 = Math.floor(y0 / c);
		const cy1 = Math.floor(y1 / c);
		if (!force) {
			for (let cx = cx0; cx <= cx1; cx++)
				for (let cy = cy0; cy <= cy1; cy++)
					for (const o of this.cells.get(cx * 100003 + cy) ?? [])
						if (x0 < o[2] && x1 > o[0] && y0 < o[3] && y1 > o[1]) return false;
		}
		const box = [x0, y0, x1, y1];
		for (let cx = cx0; cx <= cx1; cx++)
			for (let cy = cy0; cy <= cy1; cy++) {
				const key = cx * 100003 + cy;
				const list = this.cells.get(key);
				if (list) list.push(box);
				else this.cells.set(key, [box]);
			}
		return true;
	}
}

export function truncateLabel(label: string, max = LABEL_MAX_CHARS): string {
	const chars = [...label];
	return chars.length <= max ? label : chars.slice(0, max).join('').trimEnd() + '…';
}
