import { describe, expect, it } from 'vitest';
import {
	applyCanvasToWorkflowDefinition,
	workflowCanvasSignature,
	workflowEdgesFromDefinition,
	workflowNodesFromDefinition
} from './workflow-canvas-state';
import type { WorkflowDefinitionDTO } from './types';

function definition(): WorkflowDefinitionDTO {
	return {
		schemaVersion: 1,
		trigger: 'manual',
		triggerConfiguration: {},
		nodes: [
			{
				id: 'trigger',
				kind: 'trigger',
				name: 'Trigger',
				x: 0,
				y: 0,
				configuration: {}
			},
			{
				id: 'llm',
				kind: 'llm',
				name: 'Ask an LLM',
				x: 200,
				y: 0,
				configuration: {}
			}
		],
		edges: [
			{
				id: 'trigger-llm',
				sourceNodeID: 'trigger',
				sourcePort: 'output',
				targetNodeID: 'llm',
				targetPort: 'input'
			}
		]
	};
}

describe('workflow canvas state', () => {
	it('changes signature when outline edits add nodes and edges', () => {
		const draft = definition();
		const before = workflowCanvasSignature(draft);

		draft.nodes.push({
			id: 'output',
			kind: 'output',
			name: 'Output',
			x: 400,
			y: 0,
			configuration: {}
		});
		draft.edges.push({
			id: 'llm-output',
			sourceNodeID: 'llm',
			sourcePort: 'output',
			targetNodeID: 'output',
			targetPort: 'input'
		});

		expect(workflowCanvasSignature(draft)).not.toBe(before);
		expect(workflowEdgesFromDefinition(draft).map((edge) => edge.id)).toEqual([
			'trigger-llm',
			'llm-output'
		]);
	});

	it('writes refreshed canvas edges back without dropping outline-created connections', () => {
		const draft = definition();
		draft.nodes.push({
			id: 'output',
			kind: 'output',
			name: 'Output',
			x: 400,
			y: 0,
			configuration: {}
		});
		draft.edges.push({
			id: 'llm-output',
			sourceNodeID: 'llm',
			sourcePort: 'output',
			targetNodeID: 'output',
			targetPort: 'input'
		});

		const nodes = workflowNodesFromDefinition(draft);
		const edges = workflowEdgesFromDefinition(draft);
		nodes[1].position = { x: 240, y: 80 };
		applyCanvasToWorkflowDefinition(draft, nodes, edges);

		expect(draft.nodes.find((node) => node.id === 'llm')?.x).toBe(240);
		expect(draft.nodes.find((node) => node.id === 'llm')?.y).toBe(80);
		expect(draft.edges.map((edge) => edge.id)).toEqual(['trigger-llm', 'llm-output']);
	});
});
