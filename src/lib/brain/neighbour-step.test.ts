import { describe, expect, it } from 'vitest';
import type { BrainGraph } from './brain-api';
import { defaultFilters, visibleGraph } from './graph-model';
import { isArrowKey, neighbourTowards, positionSource } from './neighbour-step';

const node = (id: string, label: string) => ({ id, kind: 'note' as const, label, weight: 1 });
const graph: BrainGraph = {
	generatedAt: '2026-11-11T00:00:00Z',
	truncated: false,
	vaults: [],
	nodes: [node('C', 'Centre'), node('R', 'Bravo'), node('U', 'Alpha'), node('L', 'Charlie')],
	edges: [
		{ from: 'C', to: 'R', kind: 'link' },
		{ from: 'C', to: 'U', kind: 'link' },
		{ from: 'C', to: 'L', kind: 'link' }
	]
};
const { index } = visibleGraph(graph, defaultFilters());
const at: Record<string, { x: number; y: number }> = {
	C: { x: 0, y: 0 },
	R: { x: 10, y: 1 },
	U: { x: -1, y: -10 },
	L: { x: -10, y: 2 }
};

describe('neighbourTowards', () => {
	it('picks the neighbour closest to the arrow direction', () => {
		const pos = (id: string) => at[id];
		expect(neighbourTowards(index, 'C', 'ArrowRight', pos)).toBe('R');
		expect(neighbourTowards(index, 'C', 'ArrowUp', pos)).toBe('U');
		expect(neighbourTowards(index, 'C', 'ArrowLeft', pos)).toBe('L');
		// Nothing straight down: the smallest turn wins. L sits slightly lower
		// than R, so it is 79° off down against R's 84°.
		expect(neighbourTowards(index, 'C', 'ArrowDown', pos)).toBe('L');
	});

	it('falls back to label order without positions', () => {
		const none = () => null;
		expect(neighbourTowards(index, 'C', 'ArrowRight', none)).toBe('U');
		expect(neighbourTowards(index, 'C', 'ArrowLeft', none)).toBe('L');
	});

	it('takes positions from the renderer first, then the server pos', () => {
		const serverPos = visibleGraph(
			{
				...graph,
				nodes: graph.nodes.map((n) => ({ ...n, pos: { ...at[n.id], z: 0 } }))
			},
			defaultFilters()
		).index;
		// The renderer has laid R out to the left of C; the server thought right.
		const laid: Record<string, { x: number; y: number }> = {
			C: { x: 0, y: 0 },
			R: { x: -20, y: 0 }
		};
		const renderer = { positionOf: (id: string) => laid[id] ?? null };
		const pos = positionSource(renderer, serverPos);
		expect(pos('R')).toEqual({ x: -20, y: 0 });
		expect(pos('U')).toEqual({ x: -1, y: -10 });
		expect(neighbourTowards(serverPos, 'C', 'ArrowLeft', pos)).toBe('R');
		// Without a renderer the server positions decide.
		expect(neighbourTowards(serverPos, 'C', 'ArrowLeft', positionSource(null, serverPos))).toBe(
			'L'
		);
		// No positions anywhere: label order.
		expect(neighbourTowards(index, 'C', 'ArrowRight', positionSource(null, index))).toBe('U');
	});

	it('returns null for a point without neighbours or unknown to the index', () => {
		expect(neighbourTowards(index, 'nope', 'ArrowRight', () => null)).toBeNull();
	});

	it('recognises the four arrow keys only', () => {
		expect(isArrowKey('ArrowUp')).toBe(true);
		expect(isArrowKey('Enter')).toBe(false);
	});
});
