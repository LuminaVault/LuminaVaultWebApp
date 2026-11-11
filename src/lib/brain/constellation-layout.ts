// Pure: where every point sits in the 3D constellation. No three.js here, so
// it runs in Node and the renderer only copies numbers into its buffers.
import type { BrainNode } from './brain-api';
import type { VisibleGraph } from './graph-model';

/**
 * Memories with a server position are scaled so the bulk of them (the 95th
 * percentile of distances from the origin) spans this radius; any farther
 * memory is pulled in to it.
 */
export const CLOUD_RADIUS = 100;
/** Points with no placed neighbour sit on a sphere of this radius. */
export const SHELL_RADIUS = 120;
/** Largest offset, per axis, from the mean of a point's placed neighbours. */
export const JITTER = 6;

export type Vec = [number, number, number];

/** Share of positioned memories whose extent sets the scale (nearest rank). */
export const SCALE_PERCENTILE = 0.95;

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** FNV-1a over the id's UTF-16 code units: a stable unsigned 32-bit hash. */
export function hashID(id: string, seed = 0x811c9dc5): number {
	let h = seed >>> 0;
	for (let i = 0; i < id.length; i++) {
		h ^= id.charCodeAt(i);
		h = Math.imul(h, 0x01000193) >>> 0;
	}
	return h;
}

/**
 * Murmur3's finaliser: spreads every input bit over the output, so ids or
 * indices that differ in one character give unrelated values.
 */
export function mix32(h: number): number {
	h ^= h >>> 16;
	h = Math.imul(h, 0x85ebca6b);
	h ^= h >>> 13;
	h = Math.imul(h, 0xc2b2ae35);
	h ^= h >>> 16;
	return h >>> 0;
}

/** A stable value in [-1, 1) per id and axis. */
function unit(id: string, axis: number): number {
	return (mix32(hashID(id) + Math.imul(axis + 1, 0x9e3779b9)) / 0x100000000) * 2 - 1;
}

const byID = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function hasPosition(n: BrainNode): boolean {
	const p = n.pos;
	return (
		n.kind === 'memory' &&
		p !== undefined &&
		Number.isFinite(p.x) &&
		Number.isFinite(p.y) &&
		Number.isFinite(p.z)
	);
}

/**
 * The factor that maps server positions into the cloud: `CLOUD_RADIUS` over
 * the 95th-percentile distance of the positioned memories from the origin, so
 * one far memory does not crush the rest. Null when no memory has a usable
 * position, or when they all sit (almost) at one point at the origin.
 */
export function memoryScale(nodes: readonly BrainNode[]): number | null {
	const extents: number[] = [];
	for (const n of nodes) {
		if (!hasPosition(n)) continue;
		const p = n.pos as { x: number; y: number; z: number };
		const d = Math.hypot(p.x, p.y, p.z);
		if (Number.isFinite(d)) extents.push(d);
	}
	if (extents.length === 0) return null;
	extents.sort((a, b) => a - b);
	const at = Math.max(0, Math.ceil(extents.length * SCALE_PERCENTILE) - 1);
	const extent = extents[at];
	const scale = CLOUD_RADIUS / extent;
	return extent > 1e-9 && Number.isFinite(scale) ? scale : null;
}

/** A memory's server position in the cloud: scaled, and pulled in to `CLOUD_RADIUS` if beyond. */
function placeMemory(p: { x: number; y: number; z: number }, scale: number): Vec {
	const x = p.x * scale;
	const y = p.y * scale;
	const z = p.z * scale;
	const d = Math.hypot(x, y, z);
	if (!(d > CLOUD_RADIUS)) return [x, y, z];
	const k = CLOUD_RADIUS / d;
	return [x * k, y * k, z * k];
}

/** A point on the shell in a direction taken from its id alone. */
function shellByHash(id: string): Vec {
	const y = unit(id, 3);
	const r = Math.sqrt(Math.max(0, 1 - y * y));
	const a = (unit(id, 4) + 1) * Math.PI;
	return [Math.cos(a) * r * SHELL_RADIUS, y * SHELL_RADIUS, Math.sin(a) * r * SHELL_RADIUS];
}

/**
 * Every visible point's 3D position.
 *
 * Ids in `prior` keep their position and count as placed: a renderer passes
 * what it already shows, so a filter that hides or reveals points never moves
 * the others. Only the remaining ids are placed:
 * - a memory with `pos` keeps its direction, multiplied by `scale` (by default
 *   `memoryScale` of the visible nodes; a renderer fixes it when a graph is
 *   fresh) and pulled in to `CLOUD_RADIUS` if beyond;
 * - every other point takes the mean of its placed neighbours plus a small
 *   offset from a hash of its id, in waves outward from what is placed;
 * - points with no route to a placed point go on a shell of radius
 *   `SHELL_RADIUS`: every unlinked point, and the heaviest point of each
 *   group with no placed member (the rest of the group then gathers around
 *   it). Without a prior they take a golden-angle spiral in id order; with
 *   one, a direction from their own id, so a newcomer moves nobody.
 *
 * Deterministic, and independent of node order.
 */
export function constellationPositions(
	graph: VisibleGraph,
	prior?: ReadonlyMap<string, Vec>,
	scale?: number | null
): Map<string, Vec> {
	const out = new Map<string, Vec>();
	const neighbours = graph.index.neighbours;
	const visible = new Map<string, BrainNode>();
	for (const n of graph.nodes) visible.set(n.id, n);
	const near = (id: string): string[] => {
		const list: string[] = [];
		for (const other of neighbours.get(id) ?? [])
			if (other !== id && visible.has(other)) list.push(other);
		return list;
	};

	// 1. What is already placed, then memories with a server position.
	let anyPrior = false;
	if (prior) {
		for (const id of visible.keys()) {
			const p = prior.get(id);
			if (!p) continue;
			out.set(id, [p[0], p[1], p[2]]);
			anyPrior = true;
		}
	}
	const k = scale ?? memoryScale(graph.nodes) ?? 1;
	for (const n of visible.values()) {
		if (out.has(n.id) || !hasPosition(n)) continue;
		out.set(n.id, placeMemory(n.pos as { x: number; y: number; z: number }, k));
	}

	// 2. Shell seeds: points no wave from a placed point will ever reach.
	const reached = new Set(out.keys());
	const queue = [...out.keys()];
	for (let i = 0; i < queue.length; i++) {
		for (const other of near(queue[i])) {
			if (reached.has(other)) continue;
			reached.add(other);
			queue.push(other);
		}
	}
	const seeds: string[] = [];
	const ids = [...visible.keys()].sort(byID);
	for (const id of ids) {
		if (reached.has(id)) continue;
		// A group none of whose members is placed: flood it and seed its heaviest point.
		const group = [id];
		reached.add(id);
		for (let i = 0; i < group.length; i++) {
			for (const other of near(group[i])) {
				if (reached.has(other)) continue;
				reached.add(other);
				group.push(other);
			}
		}
		let best = group[0];
		for (const g of group) {
			const w = visible.get(g)?.weight ?? 0;
			const bw = visible.get(best)?.weight ?? 0;
			if (w > bw || (w === bw && g < best)) best = g;
		}
		seeds.push(best);
	}
	seeds.sort(byID);
	const count = seeds.length;
	for (let i = 0; i < count; i++) {
		if (anyPrior) {
			out.set(seeds[i], shellByHash(seeds[i]));
			continue;
		}
		// Fibonacci sphere: even spacing whatever the count.
		const y = 1 - (2 * (i + 0.5)) / count;
		const r = Math.sqrt(Math.max(0, 1 - y * y));
		const a = i * GOLDEN_ANGLE;
		out.set(seeds[i], [
			Math.cos(a) * r * SHELL_RADIUS,
			y * SHELL_RADIUS,
			Math.sin(a) * r * SHELL_RADIUS
		]);
	}

	// 3. Waves: each round places every point with a placed neighbour, using
	// only positions from earlier rounds, so the order inside a round is moot.
	let frontier = new Set<string>();
	for (const id of out.keys())
		for (const other of near(id)) if (!out.has(other)) frontier.add(other);
	while (frontier.size > 0) {
		const wave: [string, Vec][] = [];
		for (const id of frontier) {
			let sx = 0;
			let sy = 0;
			let sz = 0;
			let n = 0;
			for (const other of near(id)) {
				const q = out.get(other);
				if (!q) continue;
				sx += q[0];
				sy += q[1];
				sz += q[2];
				n++;
			}
			wave.push([
				id,
				[
					sx / n + unit(id, 0) * JITTER,
					sy / n + unit(id, 1) * JITTER,
					sz / n + unit(id, 2) * JITTER
				]
			]);
		}
		for (const [id, p] of wave) out.set(id, p);
		const next = new Set<string>();
		for (const [id] of wave) for (const other of near(id)) if (!out.has(other)) next.add(other);
		frontier = next;
	}
	return out;
}

/**
 * The renderer's memory of where every star is, so the sky holds still while
 * filters change. A fresh graph (no id seen before) is laid out from scratch
 * and fixes the memory scale; any later graph keeps every known id where it
 * was, including ids a filter hid and has now brought back, and places only
 * newcomers around them.
 */
export class ConstellationMemory {
	private known = new Map<string, Vec>();
	private scale: number | null = null;

	/** Whether the last `layout` started from scratch. */
	fresh = false;

	layout(graph: VisibleGraph): Map<string, Vec> {
		let anyKnown = false;
		for (const n of graph.nodes) {
			if (this.known.has(n.id)) {
				anyKnown = true;
				break;
			}
		}
		this.fresh = graph.nodes.length > 0 && !anyKnown;
		if (this.fresh) {
			this.known.clear();
			this.scale = memoryScale(graph.nodes);
		} else if (this.scale === null) {
			this.scale = memoryScale(graph.nodes);
		}
		const out = constellationPositions(graph, this.known, this.scale);
		for (const [id, p] of out) this.known.set(id, p);
		return out;
	}
}
