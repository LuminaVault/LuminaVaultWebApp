import { describe, expect, it } from 'vitest';
import type { BrainEdge, BrainGraph, BrainNode } from './brain-api';
import { CLOUD_RADIUS, constellationPositions, JITTER, SHELL_RADIUS } from './constellation-layout';
import { defaultFilters, visibleGraph, type VisibleGraph } from './graph-model';

type Vec = [number, number, number];

const node = (id: string, kind: BrainNode['kind'], rest: Partial<BrainNode> = {}) =>
	({ id, kind, label: id, weight: 0, ...rest }) as BrainNode;

function build(nodes: BrainNode[], edges: BrainEdge[]): VisibleGraph {
	const graph: BrainGraph = {
		generatedAt: '2026-11-11T00:00:00Z',
		truncated: false,
		vaults: [],
		nodes,
		edges
	};
	return visibleGraph(graph, defaultFilters());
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
