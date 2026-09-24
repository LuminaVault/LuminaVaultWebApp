import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
	ConnectionExplanation,
	KnowledgeEdge,
	KnowledgeGraph,
	KnowledgeNode
} from './knowledge-view-model.svelte';

const request = vi.fn();
const requestStream = vi.fn();

vi.mock('#lib/stores/session.svelte.js', () => ({
	session: { api: { request, requestStream } }
}));

const { KnowledgeWorkbenchViewModel } = await import('./knowledge-view-model.svelte');

const firstNode: KnowledgeNode = {
	id: '00000000-0000-4000-8000-000000000001',
	kind: 'claim',
	label: 'AI improves recall',
	confidence: 0.92,
	evidence: []
};
const secondNode: KnowledgeNode = {
	id: '00000000-0000-4000-8000-000000000002',
	kind: 'event',
	label: 'Retrieval experiment',
	confidence: 0.84,
	evidence: []
};
const edge: KnowledgeEdge = {
	id: '00000000-0000-4000-8000-000000000003',
	from: firstNode.id,
	to: secondNode.id,
	predicate: 'supports',
	state: 'asserted',
	confidence: 0.81,
	evidence: []
};
const graph: KnowledgeGraph = {
	nodes: [firstNode, secondNode],
	edges: [edge],
	generatedAt: '2026-07-13T00:00:00Z'
};
const explanation: ConnectionExplanation = {
	explanation: 'The experiment supports the claim.',
	paths: [{ id: 'path-1', nodes: [firstNode, secondNode], edges: [edge], confidence: 0.81 }],
	confidence: 0.81,
	caveats: []
};

describe('KnowledgeWorkbenchViewModel', () => {
	beforeEach(() => {
		request.mockReset();
		requestStream.mockReset();
	});

	it('selects two graph nodes and requests an explanation', async () => {
		request.mockResolvedValue(explanation);
		const vm = new KnowledgeWorkbenchViewModel();
		vm.graph = graph;

		expect(await vm.selectNode(firstNode.id)).toBe(false);
		expect(vm.selectedNodes.map((node) => node.id)).toEqual([firstNode.id]);
		expect(await vm.selectNode(secondNode.id)).toBe(true);

		expect(request).toHaveBeenCalledWith('/v1/knowledge/connections/explain', {
			method: 'POST',
			body: { fromNodeID: firstNode.id, toNodeID: secondNode.id, maxDepth: 4 }
		});
		expect(vm.highlightedKnowledgeNodeIDs).toEqual(new Set([firstNode.id, secondNode.id]));
		expect(vm.highlightedKnowledgeEdgeIDs).toEqual(new Set([edge.id]));
	});

	it('focuses highlights on the selected reasoning path and clears selection', () => {
		const vm = new KnowledgeWorkbenchViewModel();
		vm.graph = graph;
		vm.explanation = explanation;
		vm.selectedNodeIDs = [firstNode.id, secondNode.id];
		vm.selectPath('path-1');

		expect(vm.highlightedKnowledgeEdgeIDs.has(edge.id)).toBe(true);
		vm.clearNodeSelection();
		expect(vm.selectedNodeIDs).toEqual([]);
		expect(vm.explanation).toBeNull();
		expect(vm.selectedPathID).toBeNull();
	});
});
