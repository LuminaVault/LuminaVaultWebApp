<script lang="ts">
	import { untrack } from 'svelte';
	import { browser } from '$app/env';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { BrainGraphViewModel } from '#lib/brain/brain-view-model.svelte.js';
	import {
		createBrainGraph,
		type BrainGraphHandle,
		type BrainGraphMode,
		type KnowledgeRenderLink,
		type KnowledgeRenderNode
	} from '#lib/brain/graph-3d.js';
	import {
		KnowledgeWorkbenchViewModel,
		type KnowledgeEdge,
		type KnowledgeEvidence
	} from '#lib/brain/knowledge-view-model.svelte.js';
	import { cardErrorMessage, isCardLoading } from '#lib/dashboard/card-state.js';
	import BrainFilterBar from '#lib/components/brain/BrainFilterBar.svelte';
	import BrainHud from '#lib/components/brain/BrainHud.svelte';
	import BrainNodeSheet from '#lib/components/brain/BrainNodeSheet.svelte';
	import ReasoningWorkbench from '#lib/components/brain/ReasoningWorkbench.svelte';

	const vm = new BrainGraphViewModel();
	const knowledge = new KnowledgeWorkbenchViewModel();

	let container = $state<HTMLDivElement | null>(null);
	let nodeCount = $state(0);
	let graphMode = $state<BrainGraphMode>('knowledge');

	// Draft filter values, bound to the controls. They are committed to the
	// query string by Apply, and resynced from it whenever the URL changes.
	let provider = $state('');
	let model = $state('');
	let source = $state('');
	let dateRange = $state('');

	let handle: BrainGraphHandle | null = null;

	function filtersFromQuery(query: URLSearchParams) {
		const range = query.get('dateRange');
		const after = range
			? new Date(Date.now() - Number(range) * 86_400_000).toISOString()
			: undefined;
		return {
			provider: query.get('provider') || undefined,
			model: query.get('model') || undefined,
			source: query.get('source') || undefined,
			createdAfter: after
		};
	}

	// The query string is the single source of truth for what the graph shows,
	// so both controls navigate instead of mutating local state. `noScroll`
	// keeps the canvas from jumping; the effect below rebuilds the scene.
	function applyFilters(): void {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Local builder for the URL below; the URL, not this object, is the state.
		const query = new URLSearchParams();
		query.set('graph', graphMode);
		if (provider) query.set('provider', provider);
		if (model) query.set('model', model);
		if (source) query.set('source', source);
		if (dateRange) query.set('dateRange', dateRange);
		void goto(resolve(`brain?${query}`), { noScroll: true, keepFocus: true });
	}

	function setGraphMode(mode: BrainGraphMode): void {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Local builder for the URL below; the URL, not this object, is the state.
		const query = new URLSearchParams(page.url.search);
		query.set('graph', mode);
		void goto(resolve(`brain?${query}`), { noScroll: true, keepFocus: true });
	}

	// Re-runs on Apply, the layer toggle, a deep link and browser back/forward
	// alike, rebuilding the scene each time. This is what the old
	// `window.location.search =` assignment bought with a full page reload.
	$effect(() => {
		if (!browser) return;
		const query = new URLSearchParams(page.url.search);
		const host = container;
		if (!host) return;

		provider = query.get('provider') ?? '';
		model = query.get('model') ?? '';
		source = query.get('source') ?? '';
		dateRange = query.get('dateRange') ?? '';
		// Local copy so nothing in the async build reads reactive state and
		// re-enters this effect; `graphMode` mirrors it purely for the HUD.
		let mode: BrainGraphMode = query.get('graph') === 'memory' ? 'memory' : 'knowledge';
		graphMode = mode;

		let disposed = false;

		untrack(() => {
			void (async () => {
				await Promise.all([
					vm.load({ filters: filtersFromQuery(query) }),
					vm.loadFacets(),
					knowledge.load()
				]);
				if (disposed || vm.graph.status !== 'loaded') return;
				// Knowledge extraction is feature-gated; fall back to the memory
				// layer rather than rendering an empty universe.
				if (mode === 'knowledge' && !knowledge.graph?.nodes.length) {
					mode = 'memory';
					graphMode = 'memory';
				}

				const built = await createBrainGraph(
					host,
					{
						mode,
						memory: vm.graph.value,
						knowledgeNodes: (knowledge.graph?.nodes ?? []).map((node) => ({
							...node,
							title: node.label,
							score: Math.max(1, node.confidence * 100),
							graphKind: 'knowledge' as const
						})),
						knowledgeLinks: (knowledge.graph?.edges ?? []).map((edge) => ({
							...edge,
							source: edge.from,
							target: edge.to,
							weight: edge.confidence
						}))
					},
					{
						highlightedMemoryIDs: () => knowledge.highlightedMemoryIDs,
						highlightedKnowledgeNodeIDs: () => knowledge.highlightedKnowledgeNodeIDs,
						highlightedKnowledgeEdgeIDs: () => knowledge.highlightedKnowledgeEdgeIDs,
						onMemoryNode: (node) => {
							if (node.kind === 'space') {
								void goto(resolve(`spaces/${node.spaceID ?? node.id}`));
								return;
							}
							void vm.openNode(node);
						},
						onKnowledgeNode: (node: KnowledgeRenderNode) => {
							void knowledge.selectNode(node.id).finally(() => handle?.refresh());
						},
						onKnowledgeLink: (link: KnowledgeRenderLink) => {
							void knowledge.explain(link).finally(() => handle?.refresh());
						},
						onBackground: () => {
							vm.closeDetail();
							if (mode === 'knowledge') knowledge.clearNodeSelection();
							handle?.refresh();
						},
						shouldAutoRotate: () => !vm.detailOpen
					}
				);

				// A navigation may have landed while three.js was loading.
				if (disposed) {
					built.destroy();
					return;
				}
				handle = built;
				nodeCount = built.nodeCount;
			})();
		});

		return () => {
			disposed = true;
			handle?.destroy();
			handle = null;
		};
	});

	function runReasoning(): void {
		void knowledge.reason().then(() => handle?.refresh());
	}

	function selectPath(pathID: string): void {
		knowledge.selectPath(knowledge.selectedPathID === pathID ? null : pathID);
		handle?.refresh();
	}

	function clearKnowledgeSelection(): void {
		knowledge.clearNodeSelection();
		handle?.refresh();
	}

	function explainSelectedKnowledgeNodes(): void {
		const [from, to] = knowledge.selectedNodeIDs;
		if (!from || !to) return;
		void knowledge.explainNodes(from, to).then(() => handle?.refresh());
	}

	function evidenceMemory(evidence: KnowledgeEvidence): void {
		void goto(resolve(`memories?memory=${encodeURIComponent(evidence.memoryID)}`));
	}

	function explainEdge(edge: KnowledgeEdge): void {
		void knowledge.explain(edge).then(() => handle?.refresh());
	}

	function reviewEdge(edge: KnowledgeEdge, action: 'confirm' | 'dismiss'): void {
		void knowledge.review(edge, action);
	}
</script>

<svelte:head><title>Brain · LuminaVault</title></svelte:head>

<div class="brain-page">
	{#if isCardLoading(vm.graph)}
		<div class="brain-overlay"><p>Mapping your brain…</p></div>
	{:else if cardErrorMessage(vm.graph)}
		<div class="brain-overlay"><p class="err" role="alert">{cardErrorMessage(vm.graph)}</p></div>
	{/if}

	<div class="brain-canvas" bind:this={container}></div>

	<BrainHud mode={graphMode} {nodeCount} onModeChange={setGraphMode} />

	{#if graphMode === 'memory'}
		<BrainFilterBar
			bind:provider
			bind:model
			bind:source
			bind:dateRange
			facets={vm.facets}
			onApply={applyFilters}
		/>
	{/if}

	<ReasoningWorkbench
		{knowledge}
		mode={graphMode}
		onReason={runReasoning}
		onSelectPath={selectPath}
		onClearSelection={clearKnowledgeSelection}
		onExplainSelected={explainSelectedKnowledgeNodes}
		onExplainEdge={explainEdge}
		onReviewEdge={reviewEdge}
		onOpenEvidence={evidenceMemory}
	/>

	<BrainNodeSheet {vm} />
</div>

<style>
	.brain-page {
		position: relative;
		width: 100%;
		height: calc(100dvh - 4rem);
		overflow: hidden;
		background: var(--lv-background-base);
	}
	.brain-canvas {
		position: absolute;
		inset: 0;
	}
	.brain-overlay {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		z-index: 3;
		color: var(--lv-text-secondary);
		pointer-events: none;
	}
	.brain-overlay .err {
		color: var(--destructive);
	}
</style>
