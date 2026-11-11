import { describe, expect, it } from 'vitest';
import type { BrainGraph, BrainNode, LinkKind } from './brain-api';
import {
	colourKey,
	colourLegend,
	defaultFilters,
	groupMembers,
	isHub,
	litSet,
	noSimilarFound,
	searchNodes,
	visibleGraph,
	type GraphFilters
} from './graph-model';

const V1 = 'AAAAAAAA-0000-0000-0000-000000000001';
const V2 = 'BBBBBBBB-0000-0000-0000-000000000002';
const S1 = 'CCCCCCCC-0000-0000-0000-000000000003';

const node = (id: string, kind: BrainNode['kind'], label: string, rest: Partial<BrainNode> = {}) =>
	({ id, kind, label, weight: 0, ...rest }) as BrainNode;

const graph: BrainGraph = {
	generatedAt: '2026-11-11T00:00:00Z',
	truncated: false,
	vaults: [
		{ id: V1, name: 'Personal', personal: true },
		{ id: V2, name: 'Work', personal: false }
	],
	nodes: [
		node('n1', 'note', 'Go notes', { vaultID: V1, spaceID: S1 }),
		node('n2', 'note', 'Linked note', { vaultID: V1, spaceID: S1 }),
		node('n3', 'note', 'Work go', { vaultID: V2 }),
		node('orphan', 'note', 'Lonely', { vaultID: V1 }),
		node('m1', 'memory', 'A memory', { vaultID: V1 }),
		node('tag:go', 'tag', 'go'),
		node(`space:${S1}`, 'space', 'Space one', { vaultID: V1 }),
		node('author:user:U1', 'author', 'Me')
	],
	edges: [
		{ from: 'n1', to: 'n2', kind: 'link' },
		{ from: 'n1', to: 'tag:go', kind: 'tag' },
		{ from: 'n3', to: 'tag:go', kind: 'tag' },
		{ from: 'n1', to: `space:${S1}`, kind: 'space' },
		{ from: 'n2', to: `space:${S1}`, kind: 'space' },
		{ from: 'm1', to: 'n1', kind: 'source' },
		{ from: 'n1', to: 'author:user:U1', kind: 'author' },
		{ from: 'm1', to: 'author:user:U1', kind: 'author' },
		{ from: 'n1', to: 'ghost', kind: 'link' }
	]
};

const ids = (nodes: BrainNode[]) => nodes.map((n) => n.id).sort();
const filters = (patch: Partial<GraphFilters> = {}): GraphFilters => ({
	...defaultFilters(),
	...patch
});
const links = (off: LinkKind[]): GraphFilters['links'] => ({
	...defaultFilters().links,
	...Object.fromEntries(off.map((k) => [k, false]))
});

describe('defaultFilters', () => {
	it('has every link kind on except similar', () => {
		const f = defaultFilters();
		expect(f.links).toEqual({
			link: true,
			source: true,
			tag: true,
			author: true,
			entity: true,
			space: true,
			similar: false
		});
		expect(f.vaults).toBeNull();
		expect(f.showOrphans).toBe(true);
		expect(f.colourBy).toBe('vault');
	});
});

describe('visibleGraph', () => {
	it('keeps everything attached by default and drops edges with a missing endpoint', () => {
		const v = visibleGraph(graph, filters());
		expect(ids(v.nodes)).toContain('tag:go');
		expect(v.edges.find((e) => e.to === 'ghost')).toBeUndefined();
		for (const e of v.edges) {
			expect(v.index.byID.has(e.from)).toBe(true);
			expect(v.index.byID.has(e.to)).toBe(true);
		}
	});

	it('removes a hub kind and its edges when its toggle is off, keeping members', () => {
		const v = visibleGraph(graph, filters({ links: links(['tag']) }));
		expect(v.index.byID.has('tag:go')).toBe(false);
		expect(v.edges.some((e) => e.kind === 'tag')).toBe(false);
		expect(v.index.byID.has('n1')).toBe(true);
		expect(v.index.byID.has('n3')).toBe(true);
	});

	it('drops a non-hub edge kind but keeps its endpoints', () => {
		const v = visibleGraph(graph, filters({ links: links(['link']) }));
		expect(v.edges.some((e) => e.kind === 'link')).toBe(false);
		expect(v.index.byID.has('n2')).toBe(true);
	});

	it('restricting to one vault drops the other vault and the hub left with one member', () => {
		const v = visibleGraph(graph, filters({ vaults: new Set([V1]) }));
		expect(v.index.byID.has('n3')).toBe(false);
		expect(v.index.byID.has('tag:go')).toBe(false);
		expect(v.index.byID.has('n1')).toBe(true);
		expect(v.index.byID.has(`space:${S1}`)).toBe(true);
	});

	it('matches vault ids in either case', () => {
		const v = visibleGraph(graph, filters({ vaults: new Set([V1.toLowerCase()]) }));
		expect(v.index.byID.has('n1')).toBe(true);
		expect(v.index.byID.has('n3')).toBe(false);
	});

	it('drops space hubs whose vault is not selected', () => {
		const v = visibleGraph(graph, filters({ vaults: new Set([V2]) }));
		expect(v.index.byID.has(`space:${S1}`)).toBe(false);
		expect(v.index.byID.has('n1')).toBe(false);
	});

	it('drops hubs with fewer than two members', () => {
		const g: BrainGraph = {
			...graph,
			nodes: [...graph.nodes, node('tag:solo', 'tag', 'solo')],
			edges: [...graph.edges, { from: 'n2', to: 'tag:solo', kind: 'tag' }]
		};
		const v = visibleGraph(g, filters());
		expect(v.index.byID.has('tag:solo')).toBe(false);
		expect(v.edges.some((e) => e.to === 'tag:solo')).toBe(false);
	});

	it('showOrphans false removes unconnected notes and keeps linked ones', () => {
		const shown = visibleGraph(graph, filters());
		expect(shown.index.byID.has('orphan')).toBe(true);
		const v = visibleGraph(graph, filters({ showOrphans: false }));
		expect(v.index.byID.has('orphan')).toBe(false);
		expect(v.index.byID.has('n1')).toBe(true);
	});

	it('turning a toggle off can orphan a note, which showOrphans false then removes', () => {
		const g: BrainGraph = {
			...graph,
			edges: [{ from: 'm1', to: 'n1', kind: 'source' }]
		};
		const v = visibleGraph(g, filters({ showOrphans: false, links: links(['source']) }));
		expect(v.nodes.filter((n) => !isHub(n))).toEqual([]);
	});

	it('does not mutate its input and returns new arrays', () => {
		const nodes = [...graph.nodes];
		const edges = [...graph.edges];
		const v = visibleGraph(graph, filters({ showOrphans: false }));
		expect(graph.nodes).toEqual(nodes);
		expect(graph.edges).toEqual(edges);
		expect(v.nodes).not.toBe(graph.nodes);
		expect(v.edges).not.toBe(graph.edges);
	});

	it('builds neighbours and edgesOf from what is left', () => {
		const v = visibleGraph(graph, filters());
		expect([...(v.index.neighbours.get('n2') ?? [])].sort()).toEqual(['n1', `space:${S1}`]);
		expect(v.index.edgesOf.get('n2')?.length).toBe(2);
	});

	it('filters 2000 nodes in under 30 ms', () => {
		const nodes: BrainNode[] = [node('tag:big', 'tag', 'big')];
		const edges: BrainGraph['edges'] = [];
		for (let i = 0; i < 2000; i++) {
			nodes.push(node(`n${i}`, i % 2 ? 'note' : 'memory', `Item ${i}`, { vaultID: V1 }));
			edges.push({ from: `n${i}`, to: 'tag:big', kind: 'tag' });
			if (i > 0) edges.push({ from: `n${i}`, to: `n${i - 1}`, kind: 'link' });
		}
		const big: BrainGraph = { ...graph, nodes, edges };
		visibleGraph(big, filters());
		const t0 = performance.now();
		const v = visibleGraph(big, filters({ vaults: new Set([V1]), showOrphans: false }));
		const elapsed = performance.now() - t0;
		expect(v.nodes.length).toBe(2001);
		expect(elapsed).toBeLessThan(30);
	});
});

describe('litSet', () => {
	it('returns the ids plus their neighbours and nothing else', () => {
		const { index } = visibleGraph(graph, filters());
		expect([...litSet(index, ['n2'])].sort()).toEqual(['n1', 'n2', `space:${S1}`]);
	});

	it('unions several ids and ignores unknown ones', () => {
		const { index } = visibleGraph(graph, filters());
		const lit = litSet(index, ['m1', 'nope']);
		expect([...lit].sort()).toEqual(['author:user:U1', 'm1', 'n1']);
	});
});

describe('groupMembers', () => {
	it('returns the items attached to a hub', () => {
		const { index } = visibleGraph(graph, filters());
		expect(groupMembers(index, 'tag:go').sort()).toEqual(['n1', 'n3']);
	});

	it('returns an empty list for an unknown id', () => {
		const { index } = visibleGraph(graph, filters());
		expect(groupMembers(index, 'tag:none')).toEqual([]);
	});
});

describe('searchNodes', () => {
	const nodes = [
		node('1', 'note', 'Learning Go'),
		node('2', 'note', 'Go basics'),
		node('3', 'note', 'Gopher'),
		node('4', 'note', 'Unrelated')
	];

	it('matches case-insensitively, prefix matches first', () => {
		expect(searchNodes(nodes, 'GO').map((n) => n.id)).toEqual(['2', '3', '1']);
	});

	it('ignores an empty or blank query', () => {
		expect(searchNodes(nodes, '')).toEqual([]);
		expect(searchNodes(nodes, '   ')).toEqual([]);
	});

	it('honours limit, default 8', () => {
		expect(searchNodes(nodes, 'go', 2)).toHaveLength(2);
		const many = Array.from({ length: 20 }, (_, i) => node(`x${i}`, 'note', `item ${i}`));
		expect(searchNodes(many, 'item')).toHaveLength(8);
	});
});

describe('colourKey', () => {
	const { index } = visibleGraph(graph, filters());
	const get = (id: string) => index.byID.get(id) as BrainNode;

	it('vault: vaultID for items, hub for hubs without one', () => {
		expect(colourKey(get('n1'), 'vault', index)).toBe(V1);
		expect(colourKey(get('tag:go'), 'vault', index)).toBe('hub');
	});

	it('kind: the node kind', () => {
		expect(colourKey(get('m1'), 'kind', index)).toBe('memory');
	});

	it('space: spaceID or none', () => {
		expect(colourKey(get('n1'), 'space', index)).toBe(S1);
		expect(colourKey(get('m1'), 'space', index)).toBe('none');
	});

	it('author: the first author hub the item is attached to, or none', () => {
		expect(colourKey(get('n1'), 'author', index)).toBe('author:user:U1');
		expect(colourKey(get('n2'), 'author', index)).toBe('none');
	});
});

describe('noSimilarFound', () => {
	const asked = { vaults: null, focus: null, depth: 1, similar: true };
	const similarEdge = { from: 'n1', to: 'n3', kind: 'similar' as const };

	it('is true only when similar was asked for, is on, and none came back', () => {
		expect(noSimilarFound(graph, asked, true)).toBe(true);
		expect(noSimilarFound(graph, asked, false)).toBe(false);
		expect(noSimilarFound(graph, { ...asked, similar: false }, true)).toBe(false);
		expect(noSimilarFound({ ...graph, edges: [...graph.edges, similarEdge] }, asked, true)).toBe(
			false
		);
		expect(noSimilarFound(null, asked, true)).toBe(false);
		expect(noSimilarFound(graph, null, true)).toBe(false);
	});
});

describe('colourLegend', () => {
	const v = visibleGraph(graph, filters());
	const labels = (id: string) => graph.nodes.find((n) => n.id === id)?.label ?? null;

	it('lists the kinds of notes and memories by count, leaving hubs (drawn as rings) out', () => {
		const { keys, more } = colourLegend(v, 'kind', labels);
		expect(keys).toEqual([
			{ key: 'note', label: 'Note', count: 4 },
			{ key: 'memory', label: 'Memory', count: 1 }
		]);
		expect(more).toBe(0);
	});

	it('names Spaces and authors after their hubs, counting notes and memories only', () => {
		expect(colourLegend(v, 'space', labels).keys).toEqual([
			{ key: 'none', label: 'No Space', count: 3 },
			{ key: S1, label: 'Space one', count: 2 }
		]);
		expect(colourLegend(v, 'author', labels).keys).toEqual([
			{ key: 'none', label: 'No author', count: 3 },
			{ key: 'author:user:U1', label: 'Me', count: 2 }
		]);
	});

	it('shows the top eight and counts the rest', () => {
		const many: BrainGraph = {
			...graph,
			nodes: Array.from({ length: 11 }, (_, i) =>
				node(`x${i}`, 'note', `X${i}`, { spaceID: `S${i}` })
			),
			edges: []
		};
		const { keys, more } = colourLegend(visibleGraph(many, filters()), 'space', () => null);
		expect(keys).toHaveLength(8);
		expect(more).toBe(3);
	});

	it('has nothing to list for vaults, whose chips carry the dots', () => {
		expect(colourLegend(v, 'vault', labels)).toEqual({ keys: [], more: 0 });
	});
});
