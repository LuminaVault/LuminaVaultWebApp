import { describe, expect, it } from 'vitest';
import type { BrainEdge, BrainGraph, BrainNode } from './brain-api';
import {
	CLOUD_RADIUS,
	ConstellationMemory,
	constellationPositions,
	JITTER,
	memoryScale,
	SHELL_RADIUS,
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

describe('constellationPositions', () => {
	it('keeps the direction of a memory with a position, scaled into the cloud', () => {
		const out = constellationPositions(sample());
		const m1 = out.get('m1') as Vec;
		const m3 = out.get('m3') as Vec;
		// m1 is the farthest point, so it lands on the cloud's edge, on +x.
		expect(m1[0]).toBeCloseTo(CLOUD_RADIUS);
		expect(m1[1]).toBeCloseTo(0);
		expect(m1[2]).toBeCloseTo(0);
		// m3 keeps its (1, 1, 1) direction.
		const unit = 1 / Math.sqrt(3);
		expect(m3[0] / length(m3)).toBeCloseTo(unit);
		expect(m3[1] / length(m3)).toBeCloseTo(unit);
		expect(m3[2] / length(m3)).toBeCloseTo(unit);
	});

	it('places a hub at the mean of its members, within the jitter', () => {
		const out = constellationPositions(sample());
		const a = out.get('m1') as Vec;
		const b = out.get('m2') as Vec;
		const mean: Vec = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
		expect(distance(out.get('tag:go') as Vec, mean)).toBeLessThanOrEqual(
			JITTER * Math.sqrt(3) + 1e-9
		);
	});

	it('places a point near its placed neighbour, and its neighbour near it in turn', () => {
		const out = constellationPositions(sample());
		const m3 = out.get('m3') as Vec;
		const n1 = out.get('n1') as Vec;
		const n2 = out.get('n2') as Vec;
		expect(distance(n1, m3)).toBeLessThanOrEqual(JITTER * Math.sqrt(3) + 1e-9);
		expect(distance(n2, n1)).toBeLessThanOrEqual(JITTER * Math.sqrt(3) + 1e-9);
	});

	it('puts an unplaced, unlinked point on the shell', () => {
		const out = constellationPositions(sample());
		expect(Math.abs(length(out.get('lonely') as Vec) - SHELL_RADIUS)).toBeLessThan(1);
		expect(Math.abs(length(out.get('also-lonely') as Vec) - SHELL_RADIUS)).toBeLessThan(1);
		expect(distance(out.get('lonely') as Vec, out.get('also-lonely') as Vec)).toBeGreaterThan(1);
	});

	it('gives the same output for the same input', () => {
		const a = constellationPositions(sample());
		const b = constellationPositions(sample());
		expect([...a.entries()]).toEqual([...b.entries()]);
	});

	it('does not depend on the order the nodes arrive in', () => {
		const g = sample();
		const reversed: VisibleGraph = { ...g, nodes: [...g.nodes].reverse() };
		const a = constellationPositions(g);
		const b = constellationPositions(reversed);
		for (const [id, p] of a) expect(b.get(id)).toEqual(p);
	});

	it('gives every visible id a finite position', () => {
		const g = sample();
		const out = constellationPositions(g);
		expect(out.size).toBe(g.nodes.length);
		for (const n of g.nodes) {
			const p = out.get(n.id);
			expect(p).toBeDefined();
			expect((p as Vec).every(Number.isFinite)).toBe(true);
		}
	});

	it('lays out a graph with no positions at all: one seed per group on the shell, the rest near it', () => {
		const g = build(
			[node('a', 'note', { weight: 3 }), node('b', 'note'), node('c', 'note'), node('d', 'note')],
			[
				{ from: 'a', to: 'b', kind: 'link' },
				{ from: 'a', to: 'c', kind: 'link' },
				{ from: 'a', to: 'd', kind: 'link' }
			]
		);
		const out = constellationPositions(g);
		const a = out.get('a') as Vec;
		expect(Math.abs(length(a) - SHELL_RADIUS)).toBeLessThan(1);
		for (const id of ['b', 'c', 'd']) {
			expect(distance(out.get(id) as Vec, a)).toBeLessThanOrEqual(JITTER * Math.sqrt(3) + 1e-9);
		}
	});

	it('handles an empty graph and a single memory at the origin', () => {
		expect(constellationPositions(build([], [])).size).toBe(0);
		const out = constellationPositions(
			build([node('m', 'memory', { pos: { x: 0, y: 0, z: 0 } })], [])
		);
		expect(out.get('m')).toEqual([0, 0, 0]);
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
		expect([...back.entries()].sort()).toEqual([...before.entries()].sort());
	});

	it('places a newcomer from its placed neighbours and moves nobody else', () => {
		const { nodes, edges } = world();
		const memory = new ConstellationMemory();
		const before = memory.layout(build(nodes, edges));
		const after = memory.layout(
			build(
				[...nodes, node('late', 'note', { vaultID: V1 }), node('alone', 'note')],
				[...edges, { from: 'late', to: 'm3', kind: 'link' }]
			)
		);
		for (const [id, p] of before) expect(after.get(id)).toEqual(p);
		expect(distance(after.get('late') as Vec, before.get('m3') as Vec)).toBeLessThanOrEqual(
			JITTER * Math.sqrt(3) + 1e-9
		);
		expect(Math.abs(length(after.get('alone') as Vec) - SHELL_RADIUS)).toBeLessThan(1e-9);
	});

	it('keeps the scale fixed at the fresh graph: a memory arriving later does not rescale the rest', () => {
		const { nodes, edges } = world();
		const memory = new ConstellationMemory();
		const small = nodes.filter((n) => n.id !== 'far');
		const before = memory.layout(build(small, edges));
		const after = memory.layout(build(nodes, edges));
		for (const [id, p] of before) expect(after.get(id)).toEqual(p);
		// The newcomer is beyond the fixed scale, so it is pulled in to the cloud's edge.
		expect(length(after.get('far') as Vec)).toBeCloseTo(CLOUD_RADIUS);
	});

	it('starts afresh when every id is new', () => {
		const memory = new ConstellationMemory();
		memory.layout(build([node('a', 'memory', { pos: { x: 1, y: 0, z: 0 } })], []));
		const next = memory.layout(build([node('b', 'memory', { pos: { x: 0, y: 2, z: 0 } })], []));
		expect(memory.fresh).toBe(true);
		expect(next.get('b')?.[1]).toBeCloseTo(CLOUD_RADIUS);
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
