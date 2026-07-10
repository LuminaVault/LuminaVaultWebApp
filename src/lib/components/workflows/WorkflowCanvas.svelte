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
	import type { WorkflowEditor } from '$lib/workflows/workflow-editor.svelte';

	let { editor }: { editor: WorkflowEditor } = $props();
	let loadedID = $state<string | null>(null);
	let nodes = $state.raw<Node[]>([]);
	let edges = $state.raw<Edge[]>([]);

	$effect(() => {
		const detail = editor.detail;
		if (!detail || loadedID === detail.workflow.id) return;
		loadedID = detail.workflow.id;
		nodes = detail.definition.nodes.map((node) => ({
			id: node.id,
			position: { x: node.x, y: node.y },
			data: { label: node.name, kind: node.kind },
			type: node.kind === 'trigger' ? 'input' : node.kind === 'output' ? 'output' : 'default'
		}));
		edges = detail.definition.edges.map((edge) => ({
			id: edge.id,
			source: edge.sourceNodeID,
			target: edge.targetNodeID,
			sourceHandle: edge.sourcePort === 'output' ? undefined : edge.sourcePort,
			targetHandle: edge.targetPort === 'input' ? undefined : edge.targetPort
		}));
	});

	function connect(connection: Connection) {
		edges = addEdge(connection, edges);
		sync();
	}
	function sync() {
		if (!editor.detail) return;
		for (const canvasNode of nodes) {
			const node = editor.detail.definition.nodes.find((item) => item.id === canvasNode.id);
			if (node) {
				node.x = canvasNode.position.x;
				node.y = canvasNode.position.y;
			}
		}
		editor.detail.definition.edges = edges.map((edge) => ({
			id: edge.id,
			sourceNodeID: edge.source,
			sourcePort: edge.sourceHandle ?? 'output',
			targetNodeID: edge.target,
			targetPort: edge.targetHandle ?? 'input'
		}));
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
