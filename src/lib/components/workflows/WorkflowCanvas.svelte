<script lang="ts">
	import {
		addEdge,
		Background,
		BackgroundVariant,
		Controls,
		MiniMap,
		SvelteFlow,
		type Connection,
		type Edge,
		type Node
	} from '@xyflow/svelte';
	import '@xyflow/svelte/dist/style.css';
	import type { WorkflowEditor } from '#lib/workflows/workflow-editor.svelte.js';
	import {
		applyCanvasToWorkflowDefinition,
		workflowCanvasSignature,
		workflowEdgesFromDefinition,
		workflowNodesFromDefinition
	} from '#lib/workflows/workflow-canvas-state.js';

	let { editor }: { editor: WorkflowEditor } = $props();
	let loadedSignature = $state<string | null>(null);
	let nodes = $state.raw<Node[]>([]);
	let edges = $state.raw<Edge[]>([]);

	$effect(() => {
		const detail = editor.detail;
		if (!detail) {
			loadedSignature = null;
			nodes = [];
			edges = [];
			return;
		}
		const signature = workflowCanvasSignature(detail.definition);
		if (loadedSignature === signature) return;
		loadedSignature = signature;
		nodes = workflowNodesFromDefinition(detail.definition);
		edges = workflowEdgesFromDefinition(detail.definition);
	});

	function connect(connection: Connection) {
		edges = addEdge(connection, edges);
		sync();
	}
	function sync() {
		if (!editor.detail) return;
		applyCanvasToWorkflowDefinition(editor.detail.definition, nodes, edges);
		loadedSignature = workflowCanvasSignature(editor.detail.definition);
	}
</script>

<div class="h-full min-h-[34rem] overflow-hidden rounded-xl" aria-label="Workflow canvas">
	<SvelteFlow
		bind:nodes
		bind:edges
		fitView
		colorMode="system"
		onconnect={connect}
		onnodeclick={({ node }) => (editor.selectedNodeID = node.id)}
		onnodedragstop={sync}
		onedgeclick={sync}
	>
		<Controls />
		<MiniMap pannable zoomable />
		<Background variant={BackgroundVariant.Dots} gap={18} size={1} />
	</SvelteFlow>
</div>
