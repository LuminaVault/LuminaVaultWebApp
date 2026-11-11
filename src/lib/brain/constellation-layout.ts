// Pure: where every point sits in the 3D constellation. No three.js here, so
// it runs in Node and the renderer only copies numbers into its buffers.
import type { BrainNode } from './brain-api';
import type { VisibleGraph } from './graph-model';

/** Memories with a server position are scaled so the farthest lies this far out. */
export const CLOUD_RADIUS = 100;
/** Points with no placed neighbour sit on a sphere of this radius. */
export const SHELL_RADIUS = 120;
/** Largest offset, per axis, from the mean of a point's placed neighbours. */
export const JITTER = 6;

type Vec = [number, number, number];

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
 * Every visible point's 3D position. A memory with `pos` keeps its direction,
 * scaled so the cloud spans ±`CLOUD_RADIUS`. Every other point takes the mean
 * of its placed neighbours plus a small offset from a hash of its id, in
 * waves outward from what is already placed. Points with no route to a placed
 * point go on a shell of radius `SHELL_RADIUS` by golden-angle spiral in id
 * order: every unlinked point, and the heaviest point of each group that has
 * no placed member (the rest of the group then gathers around it).
 * Deterministic and independent of node order.
 */
export function constellationPositions(graph: VisibleGraph): Map<string, Vec> {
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

	// 1. Memories with a server position.
	let extent = 0;
	for (const n of visible.values()) {
		if (!hasPosition(n)) continue;
		const p = n.pos as { x: number; y: number; z: number };
		extent = Math.max(extent, Math.hypot(p.x, p.y, p.z));
	}
	const scale = extent > 0 ? CLOUD_RADIUS / extent : 1;
	for (const n of visible.values()) {
		if (!hasPosition(n)) continue;
		const p = n.pos as { x: number; y: number; z: number };
		out.set(n.id, [p.x * scale, p.y * scale, p.z * scale]);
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
			let k = 0;
			for (const other of near(id)) {
				const q = out.get(other);
				if (!q) continue;
				sx += q[0];
				sy += q[1];
				sz += q[2];
				k++;
			}
			wave.push([
				id,
				[
					sx / k + unit(id, 0) * JITTER,
					sy / k + unit(id, 1) * JITTER,
					sz / k + unit(id, 2) * JITTER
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
