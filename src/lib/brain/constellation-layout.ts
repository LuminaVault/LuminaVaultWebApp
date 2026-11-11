// Pure: where every point sits in the 3D constellation. No three.js here, so
// it runs in Node and the renderer only copies numbers into its buffers.
import {
	forceLink,
	forceSimulation,
	forceX,
	forceY,
	forceZ,
	type SimulationNode
} from 'd3-force-3d';
import { HUB_KINDS, type BrainEdge, type BrainNode, type LinkKind } from './brain-api';
import type { VisibleGraph } from './graph-model';

/**
 * Memories with a server position are scaled so the bulk of them (the 95th
 * percentile of distances from the origin) spans this radius; any farther
 * memory is pulled in to it.
 */
export const CLOUD_RADIUS = 100;
/** A fresh layout is scaled so this share of points lies within `CLOUD_RADIUS`. */
export const CLOUD_PERCENTILE = 0.95;
/** Tick budget for a fresh layout of up to `FULL_TICKS_UP_TO` points. */
export const FULL_TICKS = 300;
const FULL_TICKS_UP_TO = 500;
/** Fewest ticks a large fresh layout gets. */
const MIN_TICKS = 80;
/** Ticks when only newcomers move among fixed points. */
const INCREMENTAL_TICKS = 80;
const ALPHA_MIN = 0.001;
/** Pull of every free point toward the origin: keeps separate groups near the cloud. */
const CENTRING = 0.03;
/** Repulsion reaches this many link lengths; beyond it only the centring pull acts. */
const REPULSION_REACH = 2;
/** Repulsion strength at a link length of 30; scaled with the square of the spacing. */
const REPULSION = -750;

export type Vec = [number, number, number];

/** Share of positioned memories whose extent sets the scale (nearest rank). */
export const SCALE_PERCENTILE = 0.95;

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

/** Link length in world units before normalising: about the spacing of n points in the cloud. */
export function naturalSpacing(n: number): number {
	return Math.min(60, Math.max(8, 130 / Math.cbrt(Math.max(1, n))));
}

/** Ticks for a fresh layout of n points: the full budget up to 500, then fewer. */
export function tickBudget(n: number): number {
	if (n <= FULL_TICKS_UP_TO) return FULL_TICKS;
	return Math.max(MIN_TICKS, Math.round((FULL_TICKS * FULL_TICKS_UP_TO) / n));
}

/** A small seeded generator for d3's jiggle, so ties break the same way every run. */
function seeded(seed: number): () => number {
	let s = seed >>> 0 || 1;
	return () => {
		s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
		return s / 0x100000000;
	};
}

function percentileRadius(points: Iterable<Vec>, share: number): number {
	const r: number[] = [];
	for (const p of points) r.push(Math.hypot(p[0], p[1], p[2]));
	if (r.length === 0) return 0;
	r.sort((a, b) => a - b);
	return r[Math.max(0, Math.ceil(r.length * share) - 1)];
}

const HUB_LINK = new Set<LinkKind>(HUB_KINDS as LinkKind[]);

type Body = SimulationNode & { id: string; x: number; y: number; z: number };
type Spring = { source: string | Body; target: string | Body; kind: LinkKind };

export type ConstellationLayout = {
	positions: Map<string, Vec>;
	/** Factor from server `pos` to world units actually used, or null if none was needed. */
	scale: number | null;
	/** Link length in world units, for laying out newcomers later at the same density. */
	spacing: number;
	/** Whether the layout was normalised (no prior: a fresh layout). */
	normalised: boolean;
};

/**
 * Lays out every visible point in 3D.
 *
 * Ids in `prior` keep their position and are fixed: a renderer passes what it
 * already shows, so a filter that hides or reveals points never moves the
 * others. Memories with a server `pos` are fixed at that position times
 * `scale` (by default `memoryScale` of the visible nodes), pulled in to
 * `CLOUD_RADIUS` if beyond. Every other point is free and settles in a
 * deterministic 3D force layout: links pull (hub edges shorter, `similar`
 * longer), points repel within a cap, and a weak pull toward the origin keeps
 * separate groups and unlinked points near the cloud. No timers run: the
 * simulation is stopped at once and ticked a fixed number of times.
 *
 * Without a prior the result is scaled so 95% of points lie within
 * `CLOUD_RADIUS`, and the returned `scale` and `spacing` include that factor,
 * so a later call with a prior places newcomers at the same density.
 * Deterministic, and independent of node and edge order.
 */
export function layoutConstellation(
	graph: VisibleGraph,
	prior?: ReadonlyMap<string, Vec>,
	scale?: number | null,
	spacing?: number
): ConstellationLayout {
	const nodes = [...graph.nodes].sort((a, b) => byID(a.id, b.id));
	const n = nodes.length;
	const hasPrior = prior !== undefined && nodes.some((node) => prior.has(node.id));
	const memScale = scale ?? memoryScale(nodes);
	let space = spacing ?? naturalSpacing(n);

	// Fixed points first: what is already shown, then server positions.
	const fixed = new Map<string, Vec>();
	for (const node of nodes) {
		const p = prior?.get(node.id);
		if (p) fixed.set(node.id, [p[0], p[1], p[2]]);
		else if (hasPosition(node) && memScale !== null)
			fixed.set(node.id, placeMemory(node.pos as { x: number; y: number; z: number }, memScale));
		else if (hasPosition(node)) fixed.set(node.id, [0, 0, 0]);
	}

	const out = new Map<string, Vec>();
	const free = nodes.filter((node) => !fixed.has(node.id));
	if (free.length === 0) {
		for (const node of nodes) out.set(node.id, fixed.get(node.id) as Vec);
	} else {
		const visible = new Set(nodes.map((node) => node.id));
		const edges: BrainEdge[] = graph.edges
			.filter((e) => e.from !== e.to && visible.has(e.from) && visible.has(e.to))
			.sort((a, b) => byID(a.from, b.from) || byID(a.to, b.to) || byID(a.kind, b.kind));

		const bodies = startingPoints(nodes, graph, fixed, space, free.length);

		const springs: Spring[] = edges.map((e) => ({ source: e.from, target: e.to, kind: e.kind }));
		// Every body costs a tick, fixed or not, so the budget follows the total.
		const ticks = hasPrior ? INCREMENTAL_TICKS : tickBudget(n);
		const sim = forceSimulation<Body>([], 3).stop();
		sim
			.randomSource(seeded(0x5eed))
			.alpha(hasPrior ? 0.6 : 1)
			.alphaMin(ALPHA_MIN)
			.alphaDecay(1 - Math.pow(ALPHA_MIN, 1 / ticks))
			.nodes(bodies)
			.force(
				'link',
				forceLink<Body, Spring>(springs)
					.id((b) => b.id)
					.distance((l) =>
						HUB_LINK.has(l.kind) ? space * 0.7 : l.kind === 'similar' ? space * 1.4 : space
					)
			)
			.force('charge', shortRepulsion(space * REPULSION_REACH, REPULSION * (space / 30) ** 2))
			.force('x', forceX<Body>(0).strength(CENTRING))
			.force('y', forceY<Body>(0).strength(CENTRING))
			.force('z', forceZ<Body>(0).strength(CENTRING));
		sim.tick(ticks);
		sim.stop();
		for (const b of bodies) {
			const f = fixed.get(b.id);
			out.set(b.id, f ?? [b.x, b.y, b.z]);
		}
	}

	// A fresh layout is scaled once so the bulk fills the cloud.
	let effectiveScale = memScale;
	let normalised = false;
	if (!hasPrior) {
		const r = percentileRadius(out.values(), CLOUD_PERCENTILE);
		const f = CLOUD_RADIUS / r;
		if (r > 1e-9 && Number.isFinite(f)) {
			for (const p of out.values()) {
				p[0] *= f;
				p[1] *= f;
				p[2] *= f;
			}
			if (effectiveScale !== null) effectiveScale *= f;
			space *= f;
			normalised = true;
		}
	}
	return { positions: out, scale: effectiveScale, spacing: space, normalised };
}

/**
 * Where the free points start: fixed points stay put; the rest are reached
 * outward from them (and from each group's heaviest point, when a group has
 * nothing fixed) one link length at a time in a hashed direction, so the
 * simulation begins from the graph's own shape and settles in few ticks.
 * Neighbours are visited in id order, so the result does not depend on input order.
 */
function startingPoints(
	nodes: BrainNode[],
	graph: VisibleGraph,
	fixed: ReadonlyMap<string, Vec>,
	space: number,
	freeCount: number
): Body[] {
	const placed = new Map<string, Vec>(fixed);
	const visible = new Set(nodes.map((n) => n.id));
	const near = (id: string) =>
		[...(graph.index.neighbours.get(id) ?? [])]
			.filter((o) => o !== id && visible.has(o))
			.sort(byID);
	const queue: string[] = [];
	for (const n of nodes) if (fixed.has(n.id)) queue.push(n.id);
	const step = (from: string) => {
		const p = placed.get(from) as Vec;
		for (const other of near(from)) {
			if (placed.has(other)) continue;
			const dx = unit(other, 0);
			const dy = unit(other, 1);
			const dz = unit(other, 2);
			const len = Math.hypot(dx, dy, dz) || 1;
			placed.set(other, [
				p[0] + (dx / len) * space,
				p[1] + (dy / len) * space,
				p[2] + (dz / len) * space
			]);
			queue.push(other);
		}
	};
	const ball = space * Math.cbrt(Math.max(1, freeCount)) * 0.6;
	const byWeight = [...nodes].sort((a, b) => b.weight - a.weight || byID(a.id, b.id));
	let head = 0;
	let root = 0;
	for (;;) {
		while (head < queue.length) step(queue[head++]);
		while (root < byWeight.length && placed.has(byWeight[root].id)) root++;
		if (root >= byWeight.length) break;
		const id = byWeight[root].id;
		placed.set(id, [unit(id, 3) * ball, unit(id, 4) * ball, unit(id, 5) * ball]);
		queue.push(id);
	}
	return nodes.map((n) => {
		const p = placed.get(n.id) as Vec;
		const f = fixed.get(n.id);
		return f
			? { id: n.id, x: f[0], y: f[1], z: f[2], fx: f[0], fy: f[1], fz: f[2] }
			: { id: n.id, x: p[0], y: p[1], z: p[2] };
	});
}

/** Neighbour cells visited from each cell: half of the 26, so each pair is met once. */
const FORWARD: number[] = [];
for (let ox = -1; ox <= 1; ox++)
	for (let oy = -1; oy <= 1; oy++)
		for (let oz = -1; oz <= 1; oz++)
			if (ox > 0 || (ox === 0 && (oy > 0 || (oy === 0 && oz > 0)))) FORWARD.push(ox, oy, oz);

const GRID_SPAN = 4096;
const GRID_OFFSET = 2048;

/**
 * Short-range repulsion on a uniform grid of cells `reach` wide: each point
 * pushes only on points in its own and the neighbouring cells, so a tick
 * costs about O(n) instead of the octree build and walk of d3's many-body
 * force (measured about 8× cheaper at 2,000 points). The push follows d3's
 * many-body law (velocity change along the separation, times `strength` ×
 * alpha over distance squared) and tapers to nothing at `reach`. Long-range
 * order comes from the links and the centring pull. Cells live in an
 * open-addressing table built once per run, so a tick allocates nothing.
 */
function shortRepulsion(reach: number, strength: number) {
	let nodes: Body[] = [];
	let random: () => number = () => 0.5;
	let next = new Int32Array(0);
	/** Fixed points: two of them never need pushing apart. */
	let pinned = new Uint8Array(0);
	let keys = new Float64Array(0);
	let heads = new Int32Array(0);
	let mask = 0;
	const inv = 1 / reach;
	const reach2 = reach * reach;

	function slot(cx: number, cy: number, cz: number, make: boolean): number {
		const k = (cx * GRID_SPAN + cy) * GRID_SPAN + cz;
		let h = (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791)) & mask;
		for (;;) {
			const at = keys[h];
			if (at === k) return h;
			if (at === -1) {
				if (!make) return -1;
				keys[h] = k;
				heads[h] = -1;
				return h;
			}
			h = (h + 1) & mask;
		}
	}

	function push(a: Body, b: Body, alpha: number): void {
		let dx = b.x - a.x;
		let dy = b.y - a.y;
		let dz = b.z - a.z;
		let l2 = dx * dx + dy * dy + dz * dz;
		if (l2 >= reach2) return;
		if (l2 < 1e-12) {
			// Coincident: part them in a seeded direction.
			dx = (random() - 0.5) * 1e-6;
			dy = (random() - 0.5) * 1e-6;
			dz = (random() - 0.5) * 1e-6;
			l2 = dx * dx + dy * dy + dz * dz;
		}
		const taper = 1 - l2 / reach2;
		const w = ((strength * alpha) / l2) * taper * taper;
		a.vx = (a.vx as number) + dx * w;
		a.vy = (a.vy as number) + dy * w;
		a.vz = (a.vz as number) + dz * w;
		b.vx = (b.vx as number) - dx * w;
		b.vy = (b.vy as number) - dy * w;
		b.vz = (b.vz as number) - dz * w;
	}

	function force(alpha: number): void {
		const n = nodes.length;
		keys.fill(-1);
		for (let i = 0; i < n; i++) {
			const b = nodes[i];
			const h = slot(
				Math.floor(b.x * inv) + GRID_OFFSET,
				Math.floor(b.y * inv) + GRID_OFFSET,
				Math.floor(b.z * inv) + GRID_OFFSET,
				true
			);
			next[i] = heads[h];
			heads[h] = i;
		}
		for (let h = 0; h <= mask; h++) {
			const k = keys[h];
			if (k === -1) continue;
			const cz = k % GRID_SPAN;
			const cy = ((k - cz) / GRID_SPAN) % GRID_SPAN;
			const cx = Math.floor(k / GRID_SPAN / GRID_SPAN);
			for (let i = heads[h]; i !== -1; i = next[i]) {
				const a = nodes[i];
				const p = pinned[i];
				for (let j = next[i]; j !== -1; j = next[j])
					if (!(p && pinned[j])) push(a, nodes[j], alpha);
			}
			for (let f = 0; f < FORWARD.length; f += 3) {
				const g = slot(cx + FORWARD[f], cy + FORWARD[f + 1], cz + FORWARD[f + 2], false);
				if (g < 0) continue;
				for (let i = heads[h]; i !== -1; i = next[i]) {
					const a = nodes[i];
					const p = pinned[i];
					for (let j = heads[g]; j !== -1; j = next[j])
						if (!(p && pinned[j])) push(a, nodes[j], alpha);
				}
			}
		}
	}
	force.initialize = (ns: Body[], rand?: () => number) => {
		nodes = ns;
		if (rand) random = rand;
		next = new Int32Array(ns.length);
		pinned = new Uint8Array(ns.length);
		for (let i = 0; i < ns.length; i++) pinned[i] = ns[i].fx != null ? 1 : 0;
		let cap = 16;
		while (cap < ns.length * 4) cap *= 2;
		keys = new Float64Array(cap);
		heads = new Int32Array(cap);
		mask = cap - 1;
	};
	return force;
}

/** `layoutConstellation`'s positions alone. */
export function constellationPositions(
	graph: VisibleGraph,
	prior?: ReadonlyMap<string, Vec>,
	scale?: number | null
): Map<string, Vec> {
	return layoutConstellation(graph, prior, scale).positions;
}

/**
 * The renderer's memory of where every star is, so the sky holds still while
 * filters change. A fresh graph (no id seen before) is laid out from scratch,
 * which fixes the memory scale and the link spacing; any later graph keeps
 * every known id where it was, including ids a filter hid and has now brought
 * back, and lays out only newcomers among them.
 */
export class ConstellationMemory {
	private known = new Map<string, Vec>();
	private scale: number | null = null;
	private spacing: number | undefined;

	/** Whether the last `layout` started from scratch. */
	fresh = false;
	/** Whether the last `layout` placed any id it had not seen before. */
	grew = false;

	layout(graph: VisibleGraph): Map<string, Vec> {
		let anyKnown = false;
		let allKnown = true;
		for (const n of graph.nodes) {
			if (this.known.has(n.id)) anyKnown = true;
			else allKnown = false;
		}
		this.fresh = graph.nodes.length > 0 && !anyKnown;
		this.grew = !allKnown;
		if (allKnown) {
			const out = new Map<string, Vec>();
			for (const n of graph.nodes) {
				const p = this.known.get(n.id) as Vec;
				out.set(n.id, [p[0], p[1], p[2]]);
			}
			return out;
		}
		if (this.fresh) {
			this.known.clear();
			const result = layoutConstellation(graph);
			this.scale = result.scale;
			this.spacing = result.spacing;
			for (const [id, p] of result.positions) this.known.set(id, p);
			return copy(result.positions);
		}
		if (this.scale === null) this.scale = memoryScale(graph.nodes);
		const result = layoutConstellation(graph, this.known, this.scale, this.spacing);
		for (const [id, p] of result.positions) this.known.set(id, p);
		return copy(result.positions);
	}
}

function copy(m: Map<string, Vec>): Map<string, Vec> {
	const out = new Map<string, Vec>();
	for (const [id, p] of m) out.set(id, [p[0], p[1], p[2]]);
	return out;
}
