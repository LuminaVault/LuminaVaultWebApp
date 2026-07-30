import type { Edge, Node } from '@xyflow/svelte';
import type { WorkflowDefinitionDTO } from './types';

export function workflowCanvasSignature(definition: WorkflowDefinitionDTO) {
	return JSON.stringify({
		nodes: definition.nodes.map((node) => ({
			id: node.id,
			kind: node.kind,
			name: node.name,
			x: node.x,
			y: node.y
		})),
		edges: definition.edges.map((edge) => ({
			id: edge.id,
			sourceNodeID: edge.sourceNodeID,
			sourcePort: edge.sourcePort,
			targetNodeID: edge.targetNodeID,
			targetPort: edge.targetPort
		}))
	});
}

export function workflowNodesFromDefinition(definition: WorkflowDefinitionDTO): Node[] {
	return definition.nodes.map((node) => ({
		id: node.id,
		position: { x: node.x, y: node.y },
		data: { label: node.name, kind: node.kind },
		type: node.kind === 'trigger' ? 'input' : node.kind === 'output' ? 'output' : 'default'
	}));
}

export function workflowEdgesFromDefinition(definition: WorkflowDefinitionDTO): Edge[] {
	return definition.edges.map((edge) => ({
		id: edge.id,
		source: edge.sourceNodeID,
		target: edge.targetNodeID,
		sourceHandle: edge.sourcePort === 'output' ? undefined : edge.sourcePort,
		targetHandle: edge.targetPort === 'input' ? undefined : edge.targetPort
	}));
}

export function applyCanvasToWorkflowDefinition(
	definition: WorkflowDefinitionDTO,
	nodes: Node[],
	edges: Edge[]
) {
	for (const canvasNode of nodes) {
		const node = definition.nodes.find((item) => item.id === canvasNode.id);
		if (node) {
			node.x = canvasNode.position.x;
			node.y = canvasNode.position.y;
		}
	}
	definition.edges = edges.map((edge) => ({
		id: edge.id,
		sourceNodeID: edge.source,
		sourcePort: edge.sourceHandle ?? 'output',
		targetNodeID: edge.target,
		targetPort: edge.targetHandle ?? 'input'
	}));
}
