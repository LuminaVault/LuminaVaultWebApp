// Pure: where every point sits in the 3D constellation. No three.js here, so
// it runs in Node and the renderer only copies numbers into its buffers.
import { HUB_KINDS, type BrainNode, type LinkKind } from './brain-api';
import type { VisibleGraph } from './graph-model';

/**
 * Memories with a server position are scaled so the bulk of them (the 95th
 * percentile of distances from the origin) spans this radius; any farther
 * memory is pulled in to it.
 */
export const CLOUD_RADIUS = 100;
/** A fresh layout is scaled so this share of points lies within `CLOUD_RADIUS`. */
export const CLOUD_PERCENTILE = 0.95;
/** Tick budget for a fresh layout of up to `FULL_TICKS_UP_TO` free points. */
export const FULL_TICKS = 300;
const FULL_TICKS_UP_TO = 500;
/** Fewest ticks a large fresh layout gets. */
const MIN_TICKS = 80;
/** Most ticks when only newcomers move among fixed points. */
const INCREMENTAL_TICKS = 80;
/** Fewest ticks when only newcomers move; each newcomer adds `INCREMENTAL_TICKS_EACH`. */
const INCREMENTAL_TICKS_MIN = 30;
const INCREMENTAL_TICKS_EACH = 2;
const ALPHA_MIN = 0.001;
/** d3's velocity decay: the share of its velocity a point keeps from one tick to the next. */
const VELOCITY_KEEP = 0.6;
/** Pull of every free point toward the origin: keeps separate groups near the cloud. */
const CENTRING = 0.03;
/** Repulsion reaches this many link lengths; beyond it only the centring pull acts. */
const REPULSION_REACH = 2;
/** Repulsion strength at a link length of 30; scaled with the square of the spacing. */
const REPULSION = -750;
/**
 * Pairs nearer than this many link lengths push as if this far apart (d3's
 * `distanceMin`), so two points that start almost on top of each other part
 * at a sane speed instead of blasting out of the cloud.
 */
const REPULSION_FLOOR = 0.1;
/**
 * Most points of one grid cell that push on a point in a tick. A fuller cell
 * is sampled evenly (every k-th point, the offset turning with the tick) and
 * each sampled push counts k times, so the expected push is unchanged and a
 * crowd costs a bounded amount per point instead of one push per member.
 */
const CELL_SAMPLE = 12;
/** A run ends once no free point moves farther than this share of a link length in a tick. */
const SETTLED = 1e-3;
/**
 * A parent with c unplaced neighbours starts them in a ball of about
 * `CHILD_SPREAD` × cbrt(c) link lengths, not all on one sphere, so a hub's
 * thousand members do not begin inside each other's reach.
 */
const CHILD_SPREAD = 0.6;
/**
 * Farthest a newcomer may end up, in cloud radii. Sampled pushes count k
 * times over, so beside a tight clump of fixed points one can overshoot.
 */
const STRAY_LIMIT = 1.5;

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

/** Ticks for a fresh layout of n free points: the full budget up to 500, then fewer. */
export function tickBudget(n: number): number {
	if (n <= FULL_TICKS_UP_TO) return FULL_TICKS;
	return Math.max(MIN_TICKS, Math.round((FULL_TICKS * FULL_TICKS_UP_TO) / n));
}

/** A small seeded generator for the link force's jiggle, so ties break the same way every run. */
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
 * What the last `layoutConstellation` call cost, for tests: repulsion pair
 * visits summed over every tick, ticks run, and bodies simulated (free points).
 * Reset at the start of every call. Counted per point and cell, not per pair,
 * so counting costs nothing measurable.
 */
export const layoutCounters = { pairVisits: 0, ticks: 0, bodies: 0 };

/** Points of a graph by index in id order: positions, and which are fixed. */
type Bodies = {
	x: Float64Array;
	y: Float64Array;
	z: Float64Array;
	fixed: Uint8Array;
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
 * simulation is ticked in a plain loop, at most a fixed number of times, and
 * stops early once no point moves.
 *
 * Only free points are simulated. Fixed points push on them from a grid built
 * once and pull on them through their links; nothing loops over the fixed
 * points per tick, so placing a few newcomers among thousands costs about as
 * much as the newcomers and their surroundings.
 *
 * Without a prior (or with an empty one) the result is scaled so 95% of points
 * lie within `CLOUD_RADIUS`, and the returned `scale` and `spacing` include that
 * factor, so a later call with a prior places newcomers at the same density. A
 * non-empty prior is never rescaled, even when no visible id is in it: a
 * disjoint set is laid out at the given `scale` and `spacing` as it stands.
 * Deterministic, and independent of node and edge order.
 */
export function layoutConstellation(
	graph: VisibleGraph,
	prior?: ReadonlyMap<string, Vec>,
	scale?: number | null,
	spacing?: number
): ConstellationLayout {
	layoutCounters.pairVisits = 0;
	layoutCounters.ticks = 0;
	layoutCounters.bodies = 0;
	const nodes = [...graph.nodes].sort((a, b) => byID(a.id, b.id));
	const n = nodes.length;
	const normalise = prior === undefined || prior.size === 0;
	const memScale = scale ?? memoryScale(nodes);
	let space = spacing ?? naturalSpacing(n);

	// Fixed points first: what is already shown, then server positions.
	const at = new Map<string, number>();
	const bodies: Bodies = {
		x: new Float64Array(n),
		y: new Float64Array(n),
		z: new Float64Array(n),
		fixed: new Uint8Array(n)
	};
	let anchored = false;
	let freeCount = 0;
	for (let i = 0; i < n; i++) {
		const node = nodes[i];
		at.set(node.id, i);
		let p = prior?.get(node.id);
		if (p) anchored = true;
		else if (hasPosition(node))
			p =
				memScale === null
					? [0, 0, 0]
					: placeMemory(node.pos as { x: number; y: number; z: number }, memScale);
		if (p) {
			bodies.x[i] = p[0];
			bodies.y[i] = p[1];
			bodies.z[i] = p[2];
			bodies.fixed[i] = 1;
		} else freeCount++;
	}

	if (freeCount > 0) {
		const near = neighbourLists(nodes, graph, at);
		startingPoints(nodes, near, bodies, space, freeCount);
		const ticks = anchored
			? Math.min(INCREMENTAL_TICKS, INCREMENTAL_TICKS_MIN + INCREMENTAL_TICKS_EACH * freeCount)
			: tickBudget(freeCount);
		simulate(bodies, springs(graph, at, bodies, space), space, ticks, anchored ? 0.6 : 1);
		// Sampled pushes are rough beside a crowd of fixed points; a newcomer
		// they carried off is brought back to the edge of the cloud.
		if (!normalise) pullIn(bodies, STRAY_LIMIT * CLOUD_RADIUS);
	}

	const out = new Map<string, Vec>();
	for (let i = 0; i < n; i++) out.set(nodes[i].id, [bodies.x[i], bodies.y[i], bodies.z[i]]);

	// A fresh layout is scaled once so the bulk fills the cloud.
	let effectiveScale = memScale;
	let normalised = false;
	if (normalise) {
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

/** Free points farther than `limit` from the origin are moved in to it, along their direction. */
function pullIn(b: Bodies, limit: number): void {
	for (let i = 0; i < b.fixed.length; i++) {
		if (b.fixed[i]) continue;
		const d = Math.hypot(b.x[i], b.y[i], b.z[i]);
		if (!(d > limit)) continue;
		const k = limit / d;
		b.x[i] *= k;
		b.y[i] *= k;
		b.z[i] *= k;
	}
}

/** Each point's visible neighbours other than itself, by index in id order. */
function neighbourLists(
	nodes: BrainNode[],
	graph: VisibleGraph,
	at: ReadonlyMap<string, number>
): (i: number) => number[] {
	const cache = new Map<number, number[]>();
	return (i) => {
		let list = cache.get(i);
		if (list) return list;
		list = [];
		for (const other of graph.index.neighbours.get(nodes[i].id) ?? []) {
			const j = at.get(other);
			if (j !== undefined && j !== i) list.push(j);
		}
		list.sort((a, b) => a - b);
		cache.set(i, list);
		return list;
	};
}

/**
 * Where the free points start: fixed points stay put; the rest are reached
 * outward from them (and from each group's heaviest point, when a group has
 * nothing fixed) in a hashed direction, so the simulation begins from the
 * graph's own shape and settles in few ticks. A parent with a few children
 * puts them one link length away; one with many spreads them through a ball
 * that gives each about a link length of room. Neighbours are visited in id
 * order, so the result does not depend on input order. Only fixed points next
 * to a free one are visited.
 */
function startingPoints(
	nodes: BrainNode[],
	near: (i: number) => number[],
	bodies: Bodies,
	space: number,
	freeCount: number
): void {
	const n = nodes.length;
	const { x, y, z, fixed } = bodies;
	const placed = Uint8Array.from(fixed);
	const queue = new Int32Array(n);
	let tail = 0;
	// The fixed points with a free neighbour, in id order: the only ones that place anything.
	const seeds = new Uint8Array(n);
	for (let i = 0; i < n; i++) {
		if (fixed[i]) continue;
		for (const j of near(i)) if (fixed[j]) seeds[j] = 1;
	}
	for (let i = 0; i < n; i++) if (seeds[i]) queue[tail++] = i;
	const children: number[] = [];
	const step = (from: number) => {
		children.length = 0;
		for (const j of near(from)) if (!placed[j]) children.push(j);
		const crowd = CHILD_SPREAD * Math.cbrt(children.length);
		for (const j of children) {
			const id = nodes[j].id;
			const dx = unit(id, 0);
			const dy = unit(id, 1);
			const dz = unit(id, 2);
			const len = Math.hypot(dx, dy, dz) || 1;
			const r = space * Math.max(1, crowd * Math.cbrt((unit(id, 6) + 1) / 2));
			x[j] = x[from] + (dx / len) * r;
			y[j] = y[from] + (dy / len) * r;
			z[j] = z[from] + (dz / len) * r;
			placed[j] = 1;
			queue[tail++] = j;
		}
	};
	const ball = space * Math.cbrt(Math.max(1, freeCount)) * 0.6;
	const byWeight = [...nodes.keys()].sort((a, b) => nodes[b].weight - nodes[a].weight || a - b);
	let head = 0;
	let root = 0;
	for (;;) {
		while (head < tail) step(queue[head++]);
		while (root < n && placed[byWeight[root]]) root++;
		if (root >= n) break;
		const i = byWeight[root];
		const id = nodes[i].id;
		x[i] = unit(id, 3) * ball;
		y[i] = unit(id, 4) * ball;
		z[i] = unit(id, 5) * ball;
		placed[i] = 1;
		queue[tail++] = i;
	}
}

/** Links as parallel arrays, in a stable order. Only links with a free end are kept. */
type Springs = {
	source: Int32Array;
	target: Int32Array;
	length: Float64Array;
	strength: Float64Array;
	/** Share of the correction the target takes (d3's bias); the source takes the rest. */
	bias: Float64Array;
};

/**
 * d3's link force: strength 1 / the smaller endpoint degree, the correction
 * split by degree. Degrees count every visible link, so a hub with a
 * thousand members pulls on a newcomer exactly as it did in the fresh layout.
 */
function springs(
	graph: VisibleGraph,
	at: ReadonlyMap<string, number>,
	bodies: Bodies,
	space: number
): Springs {
	const degree = new Int32Array(bodies.fixed.length);
	const kept: { s: number; t: number; kind: LinkKind }[] = [];
	for (const e of graph.edges) {
		if (e.from === e.to) continue;
		const s = at.get(e.from);
		const t = at.get(e.to);
		if (s === undefined || t === undefined) continue;
		degree[s]++;
		degree[t]++;
		if (!(bodies.fixed[s] && bodies.fixed[t])) kept.push({ s, t, kind: e.kind });
	}
	// Indices follow id order, so this is the order of (from, to, kind) ids.
	kept.sort((a, b) => a.s - b.s || a.t - b.t || byID(a.kind, b.kind));
	const m = kept.length;
	const out: Springs = {
		source: new Int32Array(m),
		target: new Int32Array(m),
		length: new Float64Array(m),
		strength: new Float64Array(m),
		bias: new Float64Array(m)
	};
	for (let i = 0; i < m; i++) {
		const { s, t, kind } = kept[i];
		out.source[i] = s;
		out.target[i] = t;
		out.length[i] = HUB_LINK.has(kind) ? space * 0.7 : kind === 'similar' ? space * 1.4 : space;
		out.strength[i] = 1 / Math.min(degree[s], degree[t]);
		out.bias[i] = degree[s] / (degree[s] + degree[t]);
	}
	return out;
}

/** Neighbour cell offsets: the cell itself and its 26 neighbours. */
const AROUND: number[] = [];
/** Half of the 26 neighbours, so each pair of cells is met once. */
const FORWARD: number[] = [];
for (let ox = -1; ox <= 1; ox++)
	for (let oy = -1; oy <= 1; oy++)
		for (let oz = -1; oz <= 1; oz++) {
			AROUND.push(ox, oy, oz);
			if (ox > 0 || (ox === 0 && (oy > 0 || (oy === 0 && oz > 0)))) FORWARD.push(ox, oy, oz);
		}

const GRID_SPAN = 4096;
const GRID_OFFSET = 2048;

/**
 * A uniform grid of cells, in an open-addressing table: each cell's points sit
 * together in `items`, from `start` for `count`, so a crowded cell can be
 * sampled without walking it. Built from scratch for every fill; allocates
 * nothing after creation.
 */
class Grid {
	private keys: Float64Array;
	private mask: number;
	readonly cx: Int32Array;
	readonly cy: Int32Array;
	readonly cz: Int32Array;
	readonly start: Int32Array;
	readonly count: Int32Array;
	private cursor: Int32Array;
	/** Occupied slots, in the order they were first filled. */
	readonly occupied: Int32Array;
	occupiedCount = 0;
	readonly items: Int32Array;
	private slotOf: Int32Array;

	constructor(
		capacity: number,
		private readonly inv: number
	) {
		let cap = 16;
		while (cap < capacity * 2) cap *= 2;
		this.keys = new Float64Array(cap);
		this.mask = cap - 1;
		this.cx = new Int32Array(cap);
		this.cy = new Int32Array(cap);
		this.cz = new Int32Array(cap);
		this.start = new Int32Array(cap);
		this.count = new Int32Array(cap);
		this.cursor = new Int32Array(cap);
		this.occupied = new Int32Array(capacity);
		this.items = new Int32Array(capacity);
		this.slotOf = new Int32Array(capacity);
	}

	/** The slot of a cell, or -1 when the cell is empty (and `make` is false). */
	slot(cx: number, cy: number, cz: number, make: boolean): number {
		const k =
			((cx + GRID_OFFSET) * GRID_SPAN + (cy + GRID_OFFSET)) * GRID_SPAN + (cz + GRID_OFFSET);
		let h =
			(Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791)) & this.mask;
		for (;;) {
			const at = this.keys[h];
			if (at === k) return h;
			if (at === -1) {
				if (!make) return -1;
				this.keys[h] = k;
				this.cx[h] = cx;
				this.cy[h] = cy;
				this.cz[h] = cz;
				this.count[h] = 0;
				this.occupied[this.occupiedCount++] = h;
				return h;
			}
			h = (h + 1) & this.mask;
		}
	}

	/** Puts the points `ids[0..m)` in their cells. */
	fill(ids: Int32Array, m: number, b: Bodies): void {
		this.keys.fill(-1);
		this.occupiedCount = 0;
		const inv = this.inv;
		for (let t = 0; t < m; t++) {
			const i = ids[t];
			const h = this.slot(
				Math.floor(b.x[i] * inv),
				Math.floor(b.y[i] * inv),
				Math.floor(b.z[i] * inv),
				true
			);
			this.count[h]++;
			this.slotOf[t] = h;
		}
		let acc = 0;
		for (let o = 0; o < this.occupiedCount; o++) {
			const h = this.occupied[o];
			this.start[h] = acc;
			this.cursor[h] = acc;
			acc += this.count[h];
		}
		for (let t = 0; t < m; t++) this.items[this.cursor[this.slotOf[t]]++] = ids[t];
	}
}

/** What the repulsion reads and writes in one run. */
type Field = {
	x: Float64Array;
	y: Float64Array;
	z: Float64Array;
	vx: Float64Array;
	vy: Float64Array;
	vz: Float64Array;
	reach2: number;
	floor: number;
	floor2: number;
};

/** Scratch for `part`: the separation it picks for a coincident pair. */
const parted = new Float64Array(3);

/**
 * A separation for two points on the same spot: `floor` long at most, in a
 * direction hashed from the pair, opposite for the two ends.
 */
function part(a: number, j: number, floor: number): void {
	const h = mix32(Math.imul(a < j ? a : j, 0x9e3779b1) ^ (a < j ? j : a));
	const sign = a < j ? floor : -floor;
	parted[0] = ((h & 0x3ff) / 0x3ff - 0.5) * sign;
	parted[1] = (((h >>> 10) & 0x3ff) / 0x3ff - 0.5) * sign;
	parted[2] = (((h >>> 20) & 0x3ff) / 0x3ff - 0.5) * sign;
}

/** Fixed cells around the current one, filled by `repelCell`. */
const fixedCells = new Int32Array(27);

/**
 * The repulsion on the free points of cell `h`: among themselves and with the
 * free points of the forward half of the neighbouring cells (each pair once,
 * both ends pushed), then from the fixed points of all 27 cells around (only
 * the free end pushed). When the other cell holds more than `CELL_SAMPLE`
 * candidates, a point meets every k-th of them, k times over, the offset
 * turning with the point and the tick. Pairs nearer than the floor push as if
 * at the floor; coincident ones part along a hashed direction. Returns the
 * number of pairs visited.
 */
function repelCell(
	f: Field,
	moving: Grid,
	standing: Grid | null,
	h: number,
	w0: number,
	tick: number
): number {
	const { x, y, z, vx, vy, vz, reach2, floor, floor2 } = f;
	const items = moving.items;
	const cx = moving.cx[h];
	const cy = moving.cy[h];
	const cz = moving.cz[h];
	const sh = moving.start[h];
	const eh = sh + moving.count[h];
	let visits = 0;
	for (let o = -3; o < FORWARD.length; o += 3) {
		const g =
			o < 0 ? h : moving.slot(cx + FORWARD[o], cy + FORWARD[o + 1], cz + FORWARD[o + 2], false);
		if (g < 0) continue;
		const sg = moving.start[g];
		const eg = sg + moving.count[g];
		for (let k = sh; k < eh; k++) {
			const a = items[k];
			const from = g === h ? k + 1 : sg;
			const c = eg - from;
			const every = c <= CELL_SAMPLE ? 1 : Math.ceil(c / CELL_SAMPLE);
			const ax = x[a];
			const ay = y[a];
			const az = z[a];
			let pvx = 0;
			let pvy = 0;
			let pvz = 0;
			const first = from + ((k + tick) % every);
			if (first < eg) visits += ((eg - first + every - 1) / every) | 0;
			for (let m = first; m < eg; m += every) {
				const j = items[m];
				let dx = x[j] - ax;
				let dy = y[j] - ay;
				let dz = z[j] - az;
				let l2 = dx * dx + dy * dy + dz * dz;
				if (l2 >= reach2) continue;
				const taper = 1 - l2 / reach2;
				if (l2 < floor2) {
					if (l2 < 1e-12 * floor2) {
						part(a, j, floor);
						dx = parted[0];
						dy = parted[1];
						dz = parted[2];
					}
					l2 = floor2;
				}
				const w = ((w0 * every) / l2) * taper * taper;
				dx *= w;
				dy *= w;
				dz *= w;
				pvx += dx;
				pvy += dy;
				pvz += dz;
				vx[j] -= dx;
				vy[j] -= dy;
				vz[j] -= dz;
			}
			vx[a] += pvx;
			vy[a] += pvy;
			vz[a] += pvz;
		}
	}
	if (!standing) return visits;
	let nfc = 0;
	for (let o = 0; o < AROUND.length; o += 3) {
		const g = standing.slot(cx + AROUND[o], cy + AROUND[o + 1], cz + AROUND[o + 2], false);
		if (g >= 0) fixedCells[nfc++] = g;
	}
	const still = standing.items;
	for (let c = 0; c < nfc; c++) {
		const g = fixedCells[c];
		const sg = standing.start[g];
		const n = standing.count[g];
		const eg = sg + n;
		const every = n <= CELL_SAMPLE ? 1 : Math.ceil(n / CELL_SAMPLE);
		for (let k = sh; k < eh; k++) {
			const a = items[k];
			const ax = x[a];
			const ay = y[a];
			const az = z[a];
			let pvx = 0;
			let pvy = 0;
			let pvz = 0;
			const first = sg + ((a + tick) % every);
			if (first < eg) visits += ((eg - first + every - 1) / every) | 0;
			for (let m = first; m < eg; m += every) {
				const j = still[m];
				let dx = x[j] - ax;
				let dy = y[j] - ay;
				let dz = z[j] - az;
				let l2 = dx * dx + dy * dy + dz * dz;
				if (l2 >= reach2) continue;
				const taper = 1 - l2 / reach2;
				if (l2 < floor2) {
					if (l2 < 1e-12 * floor2) {
						part(a, j, floor);
						dx = parted[0];
						dy = parted[1];
						dz = parted[2];
					}
					l2 = floor2;
				}
				const w = ((w0 * every) / l2) * taper * taper;
				pvx += dx * w;
				pvy += dy * w;
				pvz += dz * w;
			}
			vx[a] += pvx;
			vy[a] += pvy;
			vz[a] += pvz;
		}
	}
	return visits;
}

/**
 * Ticks the free points: d3's link force, a short-range repulsion and a weak
 * pull toward the origin, integrated as d3 does (velocity decay 0.6). Fixed
 * points never move and their velocities stay zero.
 *
 * The repulsion follows d3's many-body law (velocity change along the
 * separation, times strength × alpha over distance squared), tapers to nothing
 * at `REPULSION_REACH` link lengths, and is floored at `REPULSION_FLOOR`. Free
 * points sit in a grid rebuilt every tick, fixed ones in a grid built once;
 * each free point is pushed by the points in its own and the neighbouring
 * cells of both, at most `CELL_SAMPLE` per cell. Long-range order comes from
 * the links and the centring pull.
 */
function simulate(b: Bodies, sp: Springs, space: number, ticks: number, alpha0: number): void {
	const n = b.fixed.length;
	const { x, y, z, fixed } = b;
	const vx = new Float64Array(n);
	const vy = new Float64Array(n);
	const vz = new Float64Array(n);
	const free = new Int32Array(n);
	const still = new Int32Array(n);
	let nf = 0;
	let ns = 0;
	for (let i = 0; i < n; i++) {
		if (fixed[i]) still[ns++] = i;
		else free[nf++] = i;
	}

	const reach = space * REPULSION_REACH;
	const reach2 = reach * reach;
	const floor = space * REPULSION_FLOOR;
	const floor2 = floor * floor;
	const strength = REPULSION * (space / 30) ** 2;
	const inv = 1 / reach;
	const moving = new Grid(nf, inv);
	let standing: Grid | null = null;
	if (ns > 0) {
		standing = new Grid(ns, inv);
		standing.fill(still, ns, b);
	}
	const field: Field = { x, y, z, vx, vy, vz, reach2, floor, floor2 };
	const random = seeded(0x5eed);
	const jiggle = () => (random() - 0.5) * 1e-6;
	const settled2 = (space * SETTLED) ** 2;
	const step2 = space * space;
	let visits = 0;
	const decay = 1 - Math.pow(ALPHA_MIN, 1 / ticks);
	let alpha = alpha0;
	let tick = 0;

	for (; tick < ticks; tick++) {
		alpha += -alpha * decay;

		// Links, in place as d3 does: each sees the velocities the earlier ones left.
		for (let e = 0; e < sp.source.length; e++) {
			const s = sp.source[e];
			const t = sp.target[e];
			let dx = x[t] + vx[t] - x[s] - vx[s] || jiggle();
			let dy = y[t] + vy[t] - y[s] - vy[s] || jiggle();
			let dz = z[t] + vz[t] - z[s] - vz[s] || jiggle();
			const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
			const k = ((l - sp.length[e]) / l) * alpha * sp.strength[e];
			dx *= k;
			dy *= k;
			dz *= k;
			const bt = sp.bias[e];
			if (!fixed[t]) {
				vx[t] -= dx * bt;
				vy[t] -= dy * bt;
				vz[t] -= dz * bt;
			}
			if (!fixed[s]) {
				vx[s] += dx * (1 - bt);
				vy[s] += dy * (1 - bt);
				vz[s] += dz * (1 - bt);
			}
		}

		// Repulsion, cell by cell.
		moving.fill(free, nf, b);
		for (let o = 0; o < moving.occupiedCount; o++)
			visits += repelCell(field, moving, standing, moving.occupied[o], strength * alpha, tick);

		// Centring, then the step.
		const pull = CENTRING * alpha;
		let most = 0;
		for (let f = 0; f < nf; f++) {
			const i = free[f];
			vx[i] = (vx[i] - x[i] * pull) * VELOCITY_KEEP;
			vy[i] = (vy[i] - y[i] * pull) * VELOCITY_KEEP;
			vz[i] = (vz[i] - z[i] * pull) * VELOCITY_KEEP;
			let d2 = vx[i] * vx[i] + vy[i] * vy[i] + vz[i] * vz[i];
			if (d2 > step2) {
				// No point moves more than a link length in a tick: a sampled
				// push counts many times over and can otherwise fling one away.
				const k = space / Math.sqrt(d2);
				vx[i] *= k;
				vy[i] *= k;
				vz[i] *= k;
				d2 = step2;
			}
			x[i] += vx[i];
			y[i] += vy[i];
			z[i] += vz[i];
			if (d2 > most) most = d2;
		}
		if (most < settled2) {
			tick++;
			break;
		}
	}
	layoutCounters.pairVisits = visits;
	layoutCounters.ticks = tick;
	layoutCounters.bodies = nf;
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
 * filters change. A graph is laid out from scratch when fewer than half of
 * its ids are known (the first graph, a small focus graph followed by the
 * full one, another vault alone): everything remembered is forgotten, and the
 * fresh layout fixes the memory scale and the link spacing, so the sky is
 * always about `CLOUD_RADIUS` across whatever came before. Any other graph
 * keeps every known id where it was, including ids a filter hid and has now
 * brought back, and lays out only newcomers among them.
 */
export class ConstellationMemory {
	private known = new Map<string, Vec>();
	private scale: number | null = null;
	private spacing: number | undefined;

	/**
	 * Whether the last `layout` was laid out from scratch (fewer than half of
	 * its ids were known): every position may have changed, and the renderer
	 * frames it afresh.
	 */
	fresh = false;
	/** Whether the last `layout` placed any id it had not seen before. */
	grew = false;

	layout(graph: VisibleGraph): Map<string, Vec> {
		let knownCount = 0;
		for (const n of graph.nodes) if (this.known.has(n.id)) knownCount++;
		const n = graph.nodes.length;
		const allKnown = knownCount === n;
		this.fresh = knownCount * 2 < n;
		this.grew = !allKnown;
		if (allKnown) {
			const out = new Map<string, Vec>();
			for (const node of graph.nodes) {
				const p = this.known.get(node.id) as Vec;
				out.set(node.id, [p[0], p[1], p[2]]);
			}
			return out;
		}
		if (this.fresh) {
			// Laid out among a few known stars at their old scale, a much larger
			// graph would overflow the cloud (and the camera's reach) several
			// times over: start again, normalised.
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
