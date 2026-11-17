import { describe, expect, it } from 'vitest';
import type { BrainEdge, BrainGraph, BrainNode } from './brain-api';
import {
	CLOUD_RADIUS,
	ConstellationMemory,
	constellationPositions,
	layoutConstellation,
	layoutCounters,
	memoryScale,
	naturalSpacing,
	tickBudget,
	type Vec
} from './constellation-layout';
import { defaultFilters, visibleGraph, type GraphFilters, type VisibleGraph } from './graph-model';

const node = (id: string, kind: BrainNode['kind'], rest: Partial<BrainNode> = {}) =>
	({ id, kind, label: id, weight: 0, ...rest }) as BrainNode;

function raw(nodes: BrainNode[], edges: BrainEdge[]): BrainGraph {
	return { generatedAt: '2026-11-11T00:00:00Z', truncated: false, vaults: [], nodes, edges };
}

function build(nodes: BrainNode[], edges: BrainEdge[], f?: GraphFilters): VisibleGraph {
	return visibleGraph(raw(nodes, edges), f ?? defaultFilters());
}

const length = (v: Vec) => Math.hypot(v[0], v[1], v[2]);
/** Map entries in id order, so two layouts compare whatever order they were built in. */
const byId = (entries: Iterable<[string, Vec]>): [string, Vec][] =>
	[...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
const distance = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const sample = () =>
	build(
		[
			node('m1', 'memory', { pos: { x: 3, y: 0, z: 0 } }),
			node('m2', 'memory', { pos: { x: 0, y: -1.5, z: 0 } }),
			node('m3', 'memory', { pos: { x: 1, y: 1, z: 1 } }),
			node('n1', 'note'),
			node('n2', 'note'),
			node('lonely', 'note'),
			node('also-lonely', 'memory'),
			node('tag:go', 'tag')
		],
		[
			{ from: 'm1', to: 'tag:go', kind: 'tag' },
			{ from: 'm2', to: 'tag:go', kind: 'tag' },
			{ from: 'n1', to: 'm3', kind: 'source' },
			{ from: 'n2', to: 'n1', kind: 'link' }
		]
	);

/** The radius within which `share` of the points lie (nearest rank). */
function percentile(out: Map<string, Vec>, share = 0.95): number {
	const r = [...out.values()].map(length).sort((x, y) => x - y);
	return r[Math.max(0, Math.ceil(r.length * share) - 1)];
}

/** A small vault: three separate groups, no server positions at all. */
const threeParts = () => {
	const nodes: BrainNode[] = [];
	const edges: BrainEdge[] = [];
	const part = (prefix: string, size: number) => {
		for (let i = 0; i < size; i++) nodes.push(node(`${prefix}${i}`, 'note'));
		for (let i = 1; i < size; i++)
			edges.push({
				from: `${prefix}${i}`,
				to: `${prefix}${Math.floor((i - 1) / 2)}`,
				kind: 'link'
			});
	};
	part('a', 10);
	part('b', 7);
	part('c', 4);
	nodes.push(node('lonely', 'note'));
	return build(nodes, edges);
};

describe('constellationPositions', () => {
	it('keeps the direction of a memory with a position', () => {
		const out = constellationPositions(sample());
		const m1 = out.get('m1') as Vec;
		const m3 = out.get('m3') as Vec;
		expect(m1[0]).toBeGreaterThan(0);
		expect(Math.abs(m1[1]) / length(m1)).toBeLessThan(1e-9);
		expect(Math.abs(m1[2]) / length(m1)).toBeLessThan(1e-9);
		const unit = 1 / Math.sqrt(3);
		expect(m3[0] / length(m3)).toBeCloseTo(unit);
		expect(m3[1] / length(m3)).toBeCloseTo(unit);
		expect(m3[2] / length(m3)).toBeCloseTo(unit);
	});

	it('scales a fresh layout so 95% of points lie within the cloud radius', () => {
		expect(percentile(constellationPositions(sample()))).toBeCloseTo(CLOUD_RADIUS);
		expect(percentile(constellationPositions(threeParts()))).toBeCloseTo(CLOUD_RADIUS);
	});

	it('keeps a linked pair closer together than an unlinked pair', () => {
		const g = threeParts();
		const out = constellationPositions(g);
		const linked = distance(out.get('a1') as Vec, out.get('a0') as Vec);
		const unlinked = distance(out.get('a9') as Vec, out.get('c3') as Vec);
		expect(linked).toBeLessThan(unlinked);
	});

	it('keeps separate groups and an unlinked point near the cloud, not stranded far away', () => {
		const out = constellationPositions(threeParts());
		for (const p of out.values()) expect(length(p)).toBeLessThan(CLOUD_RADIUS * 1.5);
		// The groups do not sit on top of each other either.
		const centre = (prefix: string, size: number): Vec => {
			const c: Vec = [0, 0, 0];
			for (let i = 0; i < size; i++) {
				const p = out.get(`${prefix}${i}`) as Vec;
				c[0] += p[0] / size;
				c[1] += p[1] / size;
				c[2] += p[2] / size;
			}
			return c;
		};
		expect(distance(centre('a', 10), centre('b', 7))).toBeGreaterThan(10);
	});

	it('makes a genuine 3D structure when nothing has a position', () => {
		const out = constellationPositions(threeParts());
		for (const axis of [0, 1, 2]) {
			const v = [...out.values()].map((p) => p[axis]);
			const mean = v.reduce((x, y) => x + y, 0) / v.length;
			const sd = Math.sqrt(v.reduce((x, y) => x + (y - mean) ** 2, 0) / v.length);
			expect(sd).toBeGreaterThan(10);
		}
	});

	it('gives the same output for the same input', () => {
		const a = constellationPositions(sample());
		const b = constellationPositions(sample());
		expect([...a.entries()]).toEqual([...b.entries()]);
		expect([...constellationPositions(threeParts())]).toEqual([
			...constellationPositions(threeParts())
		]);
	});

	it('does not depend on the order the nodes and edges arrive in', () => {
		for (const g of [sample(), threeParts()]) {
			const reversed: VisibleGraph = {
				...g,
				nodes: [...g.nodes].reverse(),
				edges: [...g.edges].reverse()
			};
			const a = constellationPositions(g);
			const b = constellationPositions(reversed);
			for (const [id, p] of a) expect(b.get(id)).toEqual(p);
		}
	});

	it('gives every visible id a finite position', () => {
		for (const g of [sample(), threeParts()]) {
			const out = constellationPositions(g);
			expect(out.size).toBe(g.nodes.length);
			for (const n of g.nodes) {
				const p = out.get(n.id);
				expect(p).toBeDefined();
				expect((p as Vec).every(Number.isFinite)).toBe(true);
			}
		}
	});

	it('leaves prior positions exactly where they were and moves only new ids', () => {
		const g = threeParts();
		const first = constellationPositions(g);
		const prior = new Map(first);
		prior.delete('c3');
		const second = layoutConstellation(g, prior, null, 20);
		expect(second.normalised).toBe(false);
		for (const [id, p] of prior) expect(second.positions.get(id)).toEqual(p);
		expect(second.positions.get('c3')?.every(Number.isFinite)).toBe(true);
	});

	it('handles an empty graph and a single memory at the origin', () => {
		expect(constellationPositions(build([], [])).size).toBe(0);
		const out = constellationPositions(
			build([node('m', 'memory', { pos: { x: 0, y: 0, z: 0 } })], [])
		);
		expect(out.get('m')).toEqual([0, 0, 0]);
		const single = constellationPositions(build([node('n', 'note')], []));
		expect(single.get('n')?.every(Number.isFinite)).toBe(true);
	});

	it('spends fewer ticks on a large graph and spaces a small one wider', () => {
		expect(tickBudget(400)).toBe(300);
		expect(tickBudget(2000)).toBeLessThan(300);
		expect(tickBudget(2000)).toBeGreaterThanOrEqual(80);
		expect(naturalSpacing(22)).toBeGreaterThan(naturalSpacing(2000));
	});
});

const V1 = 'AAAAAAAA-0000-0000-0000-000000000001';
const V2 = 'BBBBBBBB-0000-0000-0000-000000000002';

/** Memories in two vaults (the farthest in V2), notes and a tag hub. */
const world = () => ({
	nodes: [
		node('m1', 'memory', { vaultID: V1, pos: { x: 1, y: 0, z: 0 } }),
		node('m2', 'memory', { vaultID: V1, pos: { x: 0, y: 1, z: 0 } }),
		node('m3', 'memory', { vaultID: V1, pos: { x: 0, y: 0, z: -1 } }),
		node('far', 'memory', { vaultID: V2, pos: { x: 4, y: 4, z: 0 } }),
		node('n1', 'note', { vaultID: V1 }),
		node('n2', 'note', { vaultID: V1 }),
		node('n3', 'note', { vaultID: V2 }),
		node('tag:go', 'tag')
	],
	edges: [
		{ from: 'n1', to: 'm1', kind: 'source' },
		{ from: 'n1', to: 'tag:go', kind: 'tag' },
		{ from: 'n2', to: 'tag:go', kind: 'tag' },
		{ from: 'n3', to: 'tag:go', kind: 'tag' },
		{ from: 'n2', to: 'm2', kind: 'link' }
	] as BrainEdge[]
});

const filters = (patch: Partial<GraphFilters> = {}): GraphFilters => ({
	...defaultFilters(),
	...patch
});

describe('ConstellationMemory', () => {
	it('leaves every other point where it was when the farthest memory is hidden', () => {
		const { nodes, edges } = world();
		const memory = new ConstellationMemory();
		const before = memory.layout(build(nodes, edges));
		expect(memory.fresh).toBe(true);
		const after = memory.layout(build(nodes, edges, filters({ vaults: new Set([V1]) })));
		expect(memory.fresh).toBe(false);
		expect(after.has('far')).toBe(false);
		for (const [id, p] of after) expect(p).toEqual(before.get(id));
	});

	it('restores every position exactly when a hub kind is toggled off and on', () => {
		const { nodes, edges } = world();
		const memory = new ConstellationMemory();
		const before = memory.layout(build(nodes, edges));
		const noTags = memory.layout(
			build(nodes, edges, filters({ links: { ...defaultFilters().links, tag: false } }))
		);
		expect(noTags.has('tag:go')).toBe(false);
		for (const [id, p] of noTags) expect(p).toEqual(before.get(id));
		const back = memory.layout(build(nodes, edges));
		expect(byId(back.entries())).toEqual(byId(before.entries()));
	});

	it('places a newcomer near its placed neighbour and moves nobody else', () => {
		const { nodes, edges } = world();
		const memory = new ConstellationMemory();
		const before = memory.layout(build(nodes, edges));
		const after = memory.layout(
			build(
				[...nodes, node('late', 'note', { vaultID: V1 }), node('alone', 'note')],
				[...edges, { from: 'late', to: 'm3', kind: 'link' }]
			)
		);
		expect(memory.fresh).toBe(false);
		expect(memory.grew).toBe(true);
		for (const [id, p] of before) expect(after.get(id)).toEqual(p);
		const late = after.get('late') as Vec;
		const toM3 = distance(late, before.get('m3') as Vec);
		const others = [...before].filter(([id]) => id !== 'm3');
		for (const [, p] of others) expect(toM3).toBeLessThan(distance(late, p));
		expect(length(after.get('alone') as Vec)).toBeLessThan(CLOUD_RADIUS * 1.5);
	});

	it('keeps the scale fixed at the fresh graph: a memory arriving later does not rescale the rest', () => {
		const { nodes, edges } = world();
		const memory = new ConstellationMemory();
		const small = nodes.filter((n) => n.id !== 'far');
		const before = memory.layout(build(small, edges));
		const after = memory.layout(build(nodes, edges));
		for (const [id, p] of before) expect(after.get(id)).toEqual(p);
		// The newcomer is beyond the fixed scale, so it is pulled in to the cloud's edge.
		expect(length(after.get('far') as Vec)).toBeLessThanOrEqual(CLOUD_RADIUS + 1e-9);
	});

	it('starts afresh when every id is new', () => {
		const memory = new ConstellationMemory();
		memory.layout(build([node('a', 'memory', { pos: { x: 1, y: 0, z: 0 } })], []));
		const next = memory.layout(build([node('b', 'memory', { pos: { x: 0, y: 2, z: 0 } })], []));
		expect(memory.fresh).toBe(true);
		expect(next.get('b')?.[1]).toBeCloseTo(CLOUD_RADIUS);
	});

	it('lays a disjoint vault shown alone out afresh, and keeps it when both are shown', () => {
		// A `?vaults=` deep link shows vault A only; a switch to vault B alone
		// shows nothing seen before, so it starts a new sky (A is forgotten);
		// then every vault is shown, half of it known, so B stays put.
		const nodes: BrainNode[] = [];
		const edges: BrainEdge[] = [];
		for (const [v, p] of [
			[V1, 'a'],
			[V2, 'b']
		]) {
			for (let i = 0; i < 12; i++) nodes.push(node(`${p}${i}`, 'note', { vaultID: v }));
			for (let i = 1; i < 12; i++)
				edges.push({ from: `${p}${i}`, to: `${p}${Math.floor((i - 1) / 2)}`, kind: 'link' });
		}
		const memory = new ConstellationMemory();
		const onlyA = memory.layout(build(nodes, edges, filters({ vaults: new Set([V1]) })));
		const onlyB = memory.layout(build(nodes, edges, filters({ vaults: new Set([V2]) })));
		// Nothing on screen was seen before, so the renderer frames it afresh.
		expect(memory.fresh).toBe(true);
		for (const p of onlyB.values()) {
			expect(p.every(Number.isFinite)).toBe(true);
			expect(length(p)).toBeLessThan(CLOUD_RADIUS * 1.5);
		}
		expect(onlyA.size).toBe(12);
		const both = memory.layout(build(nodes, edges));
		expect(memory.fresh).toBe(false);
		expect(memory.grew).toBe(true);
		for (const [id, p] of onlyB) expect(both.get(id)).toEqual(p);
		for (const p of both.values()) expect(length(p)).toBeLessThan(CLOUD_RADIUS * 1.5);
	});
});

/** A vault of `count` notes in a tree (three children each), ids `${prefix}${i}`. */
function tree(count: number, prefix: string) {
	const nodes: BrainNode[] = [];
	const edges: BrainEdge[] = [];
	for (let i = 0; i < count; i++) nodes.push(node(`${prefix}${i}`, 'note'));
	for (let i = 1; i < count; i++)
		edges.push({ from: `${prefix}${i}`, to: `${prefix}${Math.floor((i - 1) / 3)}`, kind: 'link' });
	return { nodes, edges };
}

/** The graph made of the given nodes and the edges between them. */
const subgraph = (nodes: BrainNode[], edges: BrainEdge[]) => {
	const ids = new Set(nodes.map((n) => n.id));
	return build(
		nodes,
		edges.filter((e) => ids.has(e.from) && ids.has(e.to))
	);
};

describe('ConstellationMemory when most of the sky is new', () => {
	const near = (r: number) => Math.abs(r - CLOUD_RADIUS) / CLOUD_RADIUS;

	it('lays a large graph out afresh after a small one it contains, filling the cloud', () => {
		// "Show in graph" on one note, then "Full graph".
		const { nodes, edges } = tree(800, 's');
		const memory = new ConstellationMemory();
		memory.layout(subgraph(nodes.slice(0, 6), edges));
		const full = memory.layout(build(nodes, edges));
		expect(near(percentile(full))).toBeLessThan(0.15);
		expect(memory.fresh).toBe(true);
	});

	it('lays a large disjoint vault out afresh after a small one, filling the cloud', () => {
		const a = tree(15, 'a');
		const b = tree(800, 'b');
		const memory = new ConstellationMemory();
		memory.layout(build(a.nodes, a.edges));
		const out = memory.layout(build(b.nodes, b.edges));
		expect(near(percentile(out))).toBeLessThan(0.15);
		expect(memory.fresh).toBe(true);
	});

	it('still restores every position exactly when a filter hides 30% and shows it again', () => {
		const { nodes, edges } = tree(800, 's');
		const memory = new ConstellationMemory();
		const before = memory.layout(build(nodes, edges));
		const shown = nodes.filter((_, i) => i % 10 >= 3);
		const hidden = memory.layout(subgraph(shown, edges));
		expect(memory.fresh).toBe(false);
		for (const [id, p] of hidden) expect(p).toEqual(before.get(id));
		const back = memory.layout(build(nodes, edges));
		expect(memory.fresh).toBe(false);
		expect(byId(back.entries())).toEqual(byId(before.entries()));
	});

	it('moves no known id when 10% newcomers arrive', () => {
		const { nodes, edges } = tree(880, 's');
		const memory = new ConstellationMemory();
		const before = memory.layout(subgraph(nodes.slice(0, 800), edges));
		const after = memory.layout(build(nodes, edges));
		expect(memory.fresh).toBe(false);
		expect(memory.grew).toBe(true);
		for (const [id, p] of before) expect(after.get(id)).toEqual(p);
	});
});

/** `count` notes with no links at all, ids `${prefix}${i}`. */
const unlinked = (count: number, prefix: string, extra: string[] = []) =>
	build(
		[...extra, ...Array.from({ length: count }, (_, i) => `${prefix}${i}`)].map((id) =>
			node(id, 'note')
		),
		[]
	);

describe('repulsion between points that start close together', () => {
	// These two ids share an FNV-1a hash, so every hashed placement puts them
	// on exactly the same spot.
	const SAME_SPOT = ['star-836998', 'star-1037286'];
	// These two start about a thousandth of a link length apart.
	const NEAR_SPOT = ['near-61991', 'near-50099'];

	it('parts two coincident starting points without flinging them out of the cloud', () => {
		const out = constellationPositions(unlinked(48, 'dot-', SAME_SPOT));
		for (const p of out.values()) expect(length(p)).toBeLessThan(CLOUD_RADIUS * 1.5);
		const [a, b] = SAME_SPOT.map((id) => out.get(id) as Vec);
		expect(distance(a, b)).toBeGreaterThan(1);
	});

	it('parts two near-coincident starting points without flinging them out of the cloud', () => {
		const out = constellationPositions(unlinked(48, 'dot-', NEAR_SPOT));
		for (const p of out.values()) expect(length(p)).toBeLessThan(CLOUD_RADIUS * 1.5);
		const [a, b] = NEAR_SPOT.map((id) => out.get(id) as Vec);
		expect(distance(a, b)).toBeGreaterThan(1);
	});

	it('keeps every one of 2,000 unlinked points within 1.5 times the cloud radius', () => {
		const out = constellationPositions(unlinked(2000, 'n'));
		for (const p of out.values()) expect(length(p)).toBeLessThan(CLOUD_RADIUS * 1.5);
	});
});

/** A small LCG, so the generated graphs are the same on every run. */
function lcg(seed: number): () => number {
	let s = seed >>> 0;
	return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 0x100000000;
}

/**
 * The owner's own vault: every note has the same author, and about a third
 * also carry one of nine tags. 2,000 points in all.
 */
function singleAuthor() {
	const rnd = lcg(7);
	const nodes: BrainNode[] = [node('author:me', 'author')];
	const edges: BrainEdge[] = [];
	const tagOf = new Map<string, number>();
	for (let k = 0; k < 9; k++) nodes.push(node(`tag:${k}`, 'tag'));
	for (let i = 0; i < 1990; i++) {
		const id = `note-${i}`;
		nodes.push(node(id, 'note'));
		edges.push({ from: id, to: 'author:me', kind: 'author' });
		if (rnd() < 0.3) {
			const k = Math.floor(rnd() * 9);
			tagOf.set(id, k);
			edges.push({ from: id, to: `tag:${k}`, kind: 'tag' });
		}
	}
	return { graph: build(nodes, edges), tagOf };
}

describe('layout quality', () => {
	it('lays out a small three-part vault with linked stars close and no two on top of each other', () => {
		const g = threeParts();
		const out = constellationPositions(g);
		const linked = new Set(g.edges.flatMap((e) => [`${e.from}|${e.to}`, `${e.to}|${e.from}`]));
		const ids = [...out.keys()];
		let near = 0;
		let nearCount = 0;
		let far = 0;
		let farCount = 0;
		let closest = Infinity;
		for (let i = 0; i < ids.length; i++)
			for (let j = i + 1; j < ids.length; j++) {
				const d = distance(out.get(ids[i]) as Vec, out.get(ids[j]) as Vec);
				closest = Math.min(closest, d);
				if (linked.has(`${ids[i]}|${ids[j]}`)) {
					near += d;
					nearCount++;
				} else {
					far += d;
					farCount++;
				}
			}
		expect(near / nearCount).toBeLessThan((far / farCount) * 0.75);
		// 22 stars fill a cloud of radius 100 about 57 apart on average; closer
		// than 15, two stars and their labels run into each other.
		expect(closest).toBeGreaterThan(15);
		for (const p of out.values()) expect(length(p)).toBeLessThan(CLOUD_RADIUS * 1.5);
	});

	it('spreads a single author’s notes through a volume around the hub, with tags as clusters', () => {
		const { graph, tagOf } = singleAuthor();
		const { positions: out, spacing } = layoutConstellation(graph);
		const hub = out.get('author:me') as Vec;
		const r: number[] = [];
		for (let i = 0; i < 1990; i++) r.push(distance(out.get(`note-${i}`) as Vec, hub));
		const mean = r.reduce((x, y) => x + y, 0) / r.length;
		const sd = Math.sqrt(r.reduce((x, y) => x + (y - mean) ** 2, 0) / r.length);
		// Not a tight ball crushed onto the hub: the author links rest at 0.7
		// link lengths, so notes held there would average 0.7; a volume that
		// gives each note room sits at several (about 4 measured).
		expect(mean).toBeGreaterThan(spacing * 2);
		// Not a hollow shell either. Points uniform in a ball give sd/mean = 0.26;
		// a shell whose thickness is a fifth of its radius gives about 0.06.
		expect(sd / mean).toBeGreaterThan(0.15);
		// Notes that share a tag sit closer to each other than to the rest.
		let same = 0;
		let sameCount = 0;
		let other = 0;
		let otherCount = 0;
		const tagged = [...tagOf.keys()];
		for (let i = 0; i < tagged.length; i += 3)
			for (let j = 0; j < 1990; j += 7) {
				const b = `note-${j}`;
				if (b === tagged[i]) continue;
				const d = distance(out.get(tagged[i]) as Vec, out.get(b) as Vec);
				if (tagOf.get(b) === tagOf.get(tagged[i])) {
					same += d;
					sameCount++;
				} else {
					other += d;
					otherCount++;
				}
			}
		expect(same / sameCount).toBeLessThan((other / otherCount) * 0.75);
	});
});

describe('determinism on crowded graphs', () => {
	/** A big hub, a dense cluster of pinned memories, and notes linked to both. */
	const crowded = () => {
		const rnd = lcg(3);
		const nodes: BrainNode[] = [node('tag:big', 'tag')];
		const edges: BrainEdge[] = [];
		for (let i = 0; i < 120; i++)
			nodes.push(
				node(`m${i}`, 'memory', {
					pos: { x: 1 + rnd() * 0.01, y: rnd() * 0.01, z: rnd() * 0.01 }
				})
			);
		for (let i = 0; i < 400; i++) {
			nodes.push(node(`n${i}`, 'note'));
			edges.push({ from: `n${i}`, to: 'tag:big', kind: 'tag' });
			if (i % 4 === 0) edges.push({ from: `n${i}`, to: `m${i % 120}`, kind: 'source' });
		}
		return build(nodes, edges);
	};

	it('gives bit-identical output for any input order, fresh and incremental', () => {
		const g = crowded();
		const reversed: VisibleGraph = {
			...g,
			nodes: [...g.nodes].reverse(),
			edges: [...g.edges].reverse()
		};
		const a = layoutConstellation(g);
		const b = layoutConstellation(reversed);
		expect(byId(b.positions)).toEqual(byId(a.positions));
		const prior = new Map(a.positions);
		for (let i = 0; i < 400; i += 37) prior.delete(`n${i}`);
		const c = layoutConstellation(g, prior, a.scale, a.spacing);
		const d = layoutConstellation(reversed, prior, a.scale, a.spacing);
		expect(byId(d.positions)).toEqual(byId(c.positions));
		for (const [id, p] of prior) expect(c.positions.get(id)).toEqual(p);
		for (const p of c.positions.values()) expect(p.every(Number.isFinite)).toBe(true);
	});
});

describe('layout cost on hub-heavy graphs', () => {
	// Counted, not timed: a return of the quadratic cost shows up as pair
	// visits or simulated bodies whatever the machine.
	it('visits at most 150 pairs per free point per tick on a 2,000-point single-author vault', () => {
		const { graph } = singleAuthor();
		layoutConstellation(graph);
		const { pairVisits, ticks, bodies } = layoutCounters;
		expect(bodies).toBe(2000);
		expect(ticks).toBeGreaterThan(0);
		expect(pairVisits / (bodies * ticks)).toBeLessThanOrEqual(150);
	});

	it('simulates fewer than 100 bodies to place 9 newcomers among 2,000 points, moving nobody else', () => {
		const { graph } = singleAuthor();
		const first = layoutConstellation(graph);
		const prior = new Map(first.positions);
		for (let i = 0; i < 9; i++) prior.delete(`note-${i * 211}`);
		const next = layoutConstellation(graph, prior, first.scale, first.spacing);
		expect(layoutCounters.bodies).toBeLessThan(100);
		for (const [id, p] of prior) expect(next.positions.get(id)).toEqual(p);
		for (let i = 0; i < 9; i++)
			expect(next.positions.get(`note-${i * 211}`)?.every(Number.isFinite)).toBe(true);
	});
});

describe('newcomers beside tight clumps of pinned memories', () => {
	it('strands none of 300 newcomers beyond 1.5 times the cloud radius', () => {
		let worst = 0;
		for (const seed of [1, 2, 3, 4, 5, 6]) {
			const rnd = lcg(seed);
			const nodes: BrainNode[] = [];
			// Five tight clumps of 240 memories each.
			for (let i = 0; i < 1200; i++) {
				const c = i % 5;
				nodes.push(
					node(`m${i}`, 'memory', {
						pos: {
							x: Math.cos(c) + rnd() * 0.02,
							y: Math.sin(c) + rnd() * 0.02,
							z: (c - 2) / 3 + rnd() * 0.02
						}
					})
				);
			}
			const memory = new ConstellationMemory();
			memory.layout(build(nodes, []));
			const edges: BrainEdge[] = [];
			const more = [...nodes];
			for (let i = 0; i < 300; i++) {
				more.push(node(`n${i}`, 'note'));
				edges.push({ from: `n${i}`, to: `m${Math.floor(rnd() * 1200)}`, kind: 'source' });
			}
			const out = memory.layout(build(more, edges));
			expect(memory.fresh).toBe(false);
			for (let i = 0; i < 300; i++) worst = Math.max(worst, length(out.get(`n${i}`) as Vec));
		}
		expect(worst).toBeLessThanOrEqual(CLOUD_RADIUS * 1.5);
	});
});

describe('memoryScale and degenerate positions', () => {
	const mem = (id: string, x: number, y: number, z: number) =>
		node(id, 'memory', { pos: { x, y, z } });
	const finiteInCloud = (out: Map<string, Vec>) => {
		for (const p of out.values()) {
			expect(p.every(Number.isFinite)).toBe(true);
			expect(length(p)).toBeLessThanOrEqual(CLOUD_RADIUS + 1e-9);
		}
	};

	it('handles identical positions', () => {
		const g = build([mem('a', 2, 2, 2), mem('b', 2, 2, 2), mem('c', 2, 2, 2)], []);
		const out = constellationPositions(g);
		finiteInCloud(out);
		expect(length(out.get('a') as Vec)).toBeCloseTo(CLOUD_RADIUS);
	});

	it('handles all-zero positions: no scale, every memory at the origin', () => {
		const g = build([mem('a', 0, 0, 0), mem('b', 0, 0, 0)], []);
		expect(memoryScale(g.nodes)).toBeNull();
		const out = constellationPositions(g);
		finiteInCloud(out);
		expect(out.get('a')).toEqual([0, 0, 0]);
	});

	it('handles huge and tiny positions', () => {
		const huge = build([mem('a', 1e300, 0, 0), mem('b', 0, -1e300, 0)], []);
		const outHuge = constellationPositions(huge);
		finiteInCloud(outHuge);
		expect(outHuge.get('a')?.[0]).toBeCloseTo(CLOUD_RADIUS);
		const tiny = build([mem('a', 1e-6, 0, 0), mem('b', 0, 2e-6, 0)], []);
		const outTiny = constellationPositions(tiny);
		finiteInCloud(outTiny);
		expect(outTiny.get('b')?.[1]).toBeCloseTo(CLOUD_RADIUS);
		expect(outTiny.get('a')?.[0]).toBeCloseTo(CLOUD_RADIUS / 2);
		const vanishing = build([mem('a', 1e-12, 0, 0)], []);
		expect(memoryScale(vanishing.nodes)).toBeNull();
		finiteInCloud(constellationPositions(vanishing));
	});

	it('does not let one far outlier collapse the rest', () => {
		const nodes: BrainNode[] = [];
		for (let i = 0; i < 40; i++) nodes.push(mem(`m${i}`, Math.cos(i), Math.sin(i), (i % 5) / 5));
		nodes.push(mem('outlier', 1000, 0, 0));
		const out = constellationPositions(build(nodes, []));
		finiteInCloud(out);
		// The bulk still fills the cloud, and the outlier sits on its edge.
		let bulk = 0;
		for (let i = 0; i < 40; i++) bulk = Math.max(bulk, length(out.get(`m${i}`) as Vec));
		expect(bulk).toBeGreaterThan(CLOUD_RADIUS * 0.9);
		expect(length(out.get('outlier') as Vec)).toBeCloseTo(CLOUD_RADIUS);
	});
});
