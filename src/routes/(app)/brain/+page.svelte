<script lang="ts">
	import { onMount } from 'svelte';
	import { browser } from '$app/environment';
	import { goto } from '$app/navigation';
	import { BrainGraphViewModel, type MemoryGraphNode } from '$lib/brain/brain-view-model.svelte';
	import {
		activityColor,
		activityFromCreatedAt,
		brainPalette,
		radiusForScore
	} from '$lib/brain/brain-palette';
	import { cardErrorMessage, cardValue, isCardLoading } from '$lib/dashboard/card-state';
	import { Sheet, SheetContent, SheetHeader, SheetTitle } from '$lib/components/ui/sheet';
	import MarkdownContent from '$lib/components/chat/MarkdownContent.svelte';
	import {
		KnowledgeWorkbenchViewModel,
		type KnowledgeEdge,
		type KnowledgeNode
	} from '$lib/brain/knowledge-view-model.svelte';

	type GraphMode = 'memory' | 'knowledge';
	type KnowledgeRenderNode = KnowledgeNode & {
		title: string;
		score: number;
		graphKind: 'knowledge';
	};
	type KnowledgeRenderLink = KnowledgeEdge & {
		source: string | KnowledgeRenderNode;
		target: string | KnowledgeRenderNode;
		weight: number;
	};

	const vm = new BrainGraphViewModel();
	const knowledge = new KnowledgeWorkbenchViewModel();

	let container = $state<HTMLDivElement | null>(null);
	let nodeCount = $state(0);
	let provider = $state('');
	let model = $state('');
	let source = $state('');
	let dateRange = $state('');
	let graphMode = $state<GraphMode>('knowledge');
	let refreshGraph: (() => void) | null = null;

	onMount(() => {
		if (!browser) return;
		let graph: { _destructor?: () => void } | null = null;
		let disposed = false;
		let cleanupInteract: (() => void) | null = null;

		(async () => {
			const query = new URLSearchParams(window.location.search);
			provider = query.get('provider') ?? '';
			model = query.get('model') ?? '';
			source = query.get('source') ?? '';
			dateRange = query.get('dateRange') ?? '';
			graphMode = query.get('graph') === 'memory' ? 'memory' : 'knowledge';
			await Promise.all([
				vm.load({ filters: filtersFromQuery(query) }),
				vm.loadFacets(),
				knowledge.load()
			]);
			if (disposed || vm.graph.status !== 'loaded' || !container) return;
			if (graphMode === 'knowledge' && !knowledge.graph?.nodes.length) graphMode = 'memory';

			// Dynamic imports keep three.js out of the SSR/Workers bundle and
			// code-split it into its own chunk (loaded only when /brain opens).
			const THREE = await import('three');
			const ForceGraph3D = (await import('3d-force-graph')).default;
			const { UnrealBloomPass } =
				await import('three/examples/jsm/postprocessing/UnrealBloomPass.js');

			const palette = brainPalette();
			const memoryData = vm.graph.value;
			const knowledgeNodes: KnowledgeRenderNode[] = (knowledge.graph?.nodes ?? []).map((node) => ({
				...node,
				title: node.label,
				score: Math.max(1, node.confidence * 100),
				graphKind: 'knowledge'
			}));
			const knowledgeLinks: KnowledgeRenderLink[] = (knowledge.graph?.edges ?? []).map((edge) => ({
				...edge,
				source: edge.from,
				target: edge.to,
				weight: edge.confidence
			}));
			nodeCount = graphMode === 'knowledge' ? knowledgeNodes.length : memoryData.nodes.length;

			// Fix nodes at the server's precomputed PCA positions (jitter-free,
			// embedding-meaningful). Nodes without a position force-settle.
			const nodes =
				graphMode === 'knowledge'
					? knowledgeNodes
					: memoryData.nodes.map((n) => ({
							...n,
							fx: n.position?.x,
							fy: n.position?.y,
							fz: n.position?.z
						}));
			const links =
				graphMode === 'knowledge'
					? knowledgeLinks
					: memoryData.edges.map((e) => ({ source: e.from, target: e.to, weight: e.weight }));

			const sphere = new THREE.SphereGeometry(1, 12, 12);
			const asNode = (o: unknown) =>
				o as (MemoryGraphNode | KnowledgeRenderNode) & { x?: number; y?: number; z?: number };
			const asKnowledgeLink = (o: unknown) => o as KnowledgeRenderLink;

			const g = new ForceGraph3D(container, { controlType: 'orbit' })
				.backgroundColor(palette.void)
				.graphData({ nodes, links })
				.nodeLabel((n) => renderNodeLabel(asNode(n)))
				.nodeThreeObject((n) => {
					const node = asNode(n);
					const isKnowledge = 'graphKind' in node;
					const highlighted = isKnowledge
						? knowledge.highlightedKnowledgeNodeIDs.has(node.id)
						: knowledge.highlightedMemoryIDs.has(node.id);
					const activity = isKnowledge
						? nodeKindActivity(node.kind)
						: (node.activity ?? activityFromCreatedAt(node.createdAt));
					const mat = new THREE.MeshBasicMaterial({
						color: highlighted ? 0xfbbf24 : activityColor(activity, palette),
						transparent: true,
						opacity: 0.95
					});
					const mesh = new THREE.Mesh(sphere, mat);
					mesh.scale.setScalar(radiusForScore(node.score) * (highlighted ? 1.65 : 1));
					if (isKnowledge) return mesh;
					const provenance = node.provenance?.createdBy?.model;
					if (!provenance) return mesh;
					const group = new THREE.Group();
					group.add(mesh);
					const halo = new THREE.Mesh(
						sphere,
						new THREE.MeshBasicMaterial({
							color: providerColor(provenance.provider),
							transparent: true,
							opacity: 0.25,
							depthWrite: false
						})
					);
					halo.scale.setScalar(radiusForScore(node.score) * 1.55);
					group.add(halo);
					return group;
				})
				.linkColor((link) =>
					graphMode === 'knowledge' &&
					knowledge.highlightedKnowledgeEdgeIDs.has(asKnowledgeLink(link).id)
						? 'rgba(251,191,36,0.92)'
						: graphMode === 'memory' && linkIsHighlighted(link, knowledge.highlightedMemoryIDs)
							? 'rgba(251,191,36,0.92)'
							: graphMode === 'knowledge'
								? predicateColor(asKnowledgeLink(link).predicate)
								: palette.cold
									? `rgb(${palette.cold.r} ${palette.cold.g} ${palette.cold.b} / 0.28)`
									: 'rgba(0,212,255,0.28)'
				)
				.linkWidth((l) =>
					(
						graphMode === 'knowledge'
							? knowledge.highlightedKnowledgeEdgeIDs.has(asKnowledgeLink(l).id)
							: linkIsHighlighted(l, knowledge.highlightedMemoryIDs)
					)
						? 2.2
						: 0.3 + ((l as { weight?: number }).weight ?? 0.5) * 0.8
				)
				.linkOpacity(0.4)
				// Synapse-like signal flow along the stronger edges.
				.linkDirectionalParticles((l) => (((l as { weight?: number }).weight ?? 0) > 0.6 ? 2 : 0))
				.linkDirectionalParticleSpeed(0.006)
				.linkDirectionalParticleWidth(1.2)
				.onNodeClick((n) => {
					const node = asNode(n);
					flyTo(g, node);
					if ('graphKind' in node) {
						void knowledge.selectNode(node.id).finally(() => g.refresh());
						return;
					}
					if (node.kind === 'space') {
						void goto(`/spaces/${node.spaceID ?? node.id}`);
						return;
					}
					void vm.openNode(node);
				})
				.onLinkClick((link) => {
					if (graphMode !== 'knowledge') return;
					void knowledge.explain(asKnowledgeLink(link)).finally(() => g.refresh());
				})
				.onBackgroundClick(() => {
					vm.closeDetail();
					if (graphMode === 'knowledge') knowledge.clearNodeSelection();
					g.refresh();
				});

			// ── Universe atmosphere ──────────────────────────────────────────
			const scene = g.scene();
			// Depth fog: distant nodes recede into the void.
			scene.fog = new THREE.FogExp2(palette.void, 0.0016);
			// Starfield backdrop.
			scene.add(makeStarfield(THREE));

			// Stronger additive bloom → the "living brain" glow.
			const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 1.8, 0.7, 0.05);
			g.postProcessingComposer().addPass(bloom);

			// ── Idle auto-rotate (OrbitControls), paused on interaction ───────
			const reduce =
				typeof window !== 'undefined' &&
				window.matchMedia('(prefers-reduced-motion: reduce)').matches;
			const controls = g.controls() as { autoRotate: boolean; autoRotateSpeed: number };
			controls.autoRotateSpeed = 0.45;
			controls.autoRotate = !reduce;
			if (!reduce) {
				const pause = () => (controls.autoRotate = false);
				const resume = () => {
					if (!vm.detailOpen) controls.autoRotate = true;
				};
				container.addEventListener('pointerdown', pause);
				window.addEventListener('pointerup', resume);
				cleanupInteract = () => {
					container?.removeEventListener('pointerdown', pause);
					window.removeEventListener('pointerup', resume);
				};
			}

			graph = g as unknown as { _destructor?: () => void };
			refreshGraph = () => g.refresh();
		})();

		return () => {
			disposed = true;
			cleanupInteract?.();
			graph?._destructor?.();
			refreshGraph = null;
		};
	});

	// Fly the camera to frame a node (typed loosely — lib nodes carry x/y/z).
	function flyTo(
		g: { cameraPosition: (p: object, look: object, ms: number) => void },
		node: { x?: number; y?: number; z?: number }
	) {
		const dist = 120;
		const ratio = 1 + dist / Math.hypot(node.x || 1, node.y || 1, node.z || 1);
		g.cameraPosition(
			{ x: (node.x || 0) * ratio, y: (node.y || 0) * ratio, z: (node.z || 0) * ratio },
			{ x: node.x || 0, y: node.y || 0, z: node.z || 0 },
			900
		);
	}

	function makeStarfield(THREE: typeof import('three')) {
		const count = 2600;
		const positions = new Float32Array(count * 3);
		for (let i = 0; i < count; i++) {
			// Uniform-ish points on a large shell around the cluster.
			const r = 600 + Math.sin(i * 12.9898) * 240;
			const theta = i * 2.399963; // golden angle
			const phi = Math.acos(1 - (2 * (i + 0.5)) / count);
			positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
			positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
			positions[i * 3 + 2] = r * Math.cos(phi);
		}
		const geo = new THREE.BufferGeometry();
		geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
		const mat = new THREE.PointsMaterial({
			color: 0x9fd4ff, // cyan-white
			size: 1.4,
			sizeAttenuation: true,
			transparent: true,
			opacity: 0.55,
			depthWrite: false
		});
		return new THREE.Points(geo, mat);
	}

	function fmtDate(iso?: string): string {
		return iso ? new Date(iso).toLocaleDateString() : '';
	}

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

	function applyFilters(): void {
		const query = new URLSearchParams();
		query.set('graph', graphMode);
		if (provider) query.set('provider', provider);
		if (model) query.set('model', model);
		if (source) query.set('source', source);
		if (dateRange) query.set('dateRange', dateRange);
		window.location.search = query.toString();
	}

	function setGraphMode(mode: GraphMode): void {
		const query = new URLSearchParams(window.location.search);
		query.set('graph', mode);
		window.location.search = query.toString();
	}

	function nodeLabel(node: MemoryGraphNode): string {
		const model = node.provenance?.createdBy?.model;
		return model ? `${node.title} · ${model.provider}/${model.model}` : node.title;
	}

	function renderNodeLabel(node: MemoryGraphNode | KnowledgeRenderNode): string {
		if ('graphKind' in node) {
			return `${node.label} · ${node.kind} · ${Math.round(node.confidence * 100)}%`;
		}
		return nodeLabel(node);
	}

	function nodeKindActivity(kind: KnowledgeNode['kind']): number {
		if (kind === 'claim') return 0.9;
		if (kind === 'event') return 0.6;
		return 0.25;
	}

	function predicateColor(predicate: KnowledgeEdge['predicate']): string {
		switch (predicate) {
			case 'contradicts':
				return 'rgba(251,113,133,0.82)';
			case 'causes':
			case 'precedes':
				return 'rgba(251,191,36,0.76)';
			case 'supports':
				return 'rgba(52,211,153,0.72)';
			default:
				return 'rgba(103,232,249,0.42)';
		}
	}

	function providerColor(value: string): number {
		let hash = 0;
		for (const character of value) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
		return [0x00d4ff, 0xa78bfa, 0x34d399, 0xf59e0b, 0xfb7185][hash % 5];
	}

	async function runReasoning(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		await knowledge.reason();
		refreshGraph?.();
	}

	function selectPath(pathID: string): void {
		knowledge.selectPath(knowledge.selectedPathID === pathID ? null : pathID);
		refreshGraph?.();
	}

	function clearKnowledgeSelection(): void {
		knowledge.clearNodeSelection();
		refreshGraph?.();
	}

	async function explainSelectedKnowledgeNodes(): Promise<void> {
		const [from, to] = knowledge.selectedNodeIDs;
		if (!from || !to) return;
		await knowledge.explainNodes(from, to);
		refreshGraph?.();
	}

	function evidenceMemory(evidence: { memoryID: string }): void {
		void goto(`/memories?memory=${encodeURIComponent(evidence.memoryID)}`);
	}

	function linkIsHighlighted(link: unknown, highlighted: Set<string>): boolean {
		const value = link as { source?: string | { id?: string }; target?: string | { id?: string } };
		const source = typeof value.source === 'string' ? value.source : value.source?.id;
		const target = typeof value.target === 'string' ? value.target : value.target?.id;
		return Boolean(source && target && highlighted.has(source) && highlighted.has(target));
	}

	function explain(edge: KnowledgeEdge): void {
		void knowledge.explain(edge);
	}

	function review(edge: KnowledgeEdge, action: 'confirm' | 'dismiss'): void {
		void knowledge.review(edge, action);
	}
</script>

<svelte:head><title>Brain · LuminaVault</title></svelte:head>

<div class="brain-page">
	{#if isCardLoading(vm.graph)}
		<div class="brain-overlay"><p>Mapping your brain…</p></div>
	{:else if cardErrorMessage(vm.graph)}
		<div class="brain-overlay"><p class="err">{cardErrorMessage(vm.graph)}</p></div>
	{/if}

	<div class="brain-canvas" bind:this={container}></div>

	<div class="brain-hud">
		<span class="lv-kicker">Constellation / Live</span>
		<span class="brain-title">{graphMode === 'knowledge' ? 'Reasoning Graph' : 'Your Brain'}</span>
		{#if nodeCount > 0}<span class="brain-sub"
				>{nodeCount} nodes · drag to orbit · {graphMode === 'knowledge'
					? 'select two nodes or an edge to explain'
					: 'tap to open'}</span
			>{/if}
		<div class="brain-mode" aria-label="Graph layer">
			<button
				type="button"
				class:active={graphMode === 'knowledge'}
				onclick={() => setGraphMode('knowledge')}>Knowledge</button
			>
			<button
				type="button"
				class:active={graphMode === 'memory'}
				onclick={() => setGraphMode('memory')}>Memories</button
			>
		</div>
	</div>

	<div class="brain-filters" class:hidden={graphMode === 'knowledge'}>
		<select bind:value={provider} aria-label="Filter by provider">
			<option value="">All providers</option>
			{#if vm.facets.status === 'loaded'}
				{#each vm.facets.value.providers as facet (facet.value)}<option value={facet.value}
						>{facet.value} ({facet.count})</option
					>{/each}
			{/if}
		</select>
		<select bind:value={model} aria-label="Filter by model">
			<option value="">All models</option>
			{#if vm.facets.status === 'loaded'}
				{#each vm.facets.value.models as facet (facet.value)}<option value={facet.value}
						>{facet.value} ({facet.count})</option
					>{/each}
			{/if}
		</select>
		<select bind:value={source} aria-label="Filter by source">
			<option value="">All sources</option>
			{#if vm.facets.status === 'loaded'}
				{#each vm.facets.value.sources as facet (facet.value)}<option value={facet.value}
						>{facet.value.replaceAll('_', ' ')} ({facet.count})</option
					>{/each}
			{/if}
		</select>
		<select bind:value={dateRange} aria-label="Filter by date">
			<option value="">All time</option><option value="7">Last 7 days</option><option value="30"
				>Last 30 days</option
			><option value="90">Last 90 days</option>
		</select>
		<button type="button" onclick={applyFilters}>Apply</button>
	</div>

	<aside class="reasoning-workbench" aria-label="Reasoning workbench">
		<div class="workbench-heading">
			<div>
				<strong>Reason over your brain</strong>
				<span>{knowledge.graph?.nodes.length ?? 0} knowledge nodes</span>
			</div>
		</div>
		{#if graphMode === 'knowledge'}
			<div class="connection-picker" aria-live="polite">
				{#if knowledge.selectedNodes.length === 0}
					<span>Select a claim, entity, or event to start a connection trace.</span>
				{:else if knowledge.selectedNodes.length === 1}
					<span
						><strong>{knowledge.selectedNodes[0].label}</strong> selected. Choose another node.</span
					>
				{:else}
					<div>
						<span
							><strong>{knowledge.selectedNodes[0].label}</strong> ↔
							<strong>{knowledge.selectedNodes[1].label}</strong></span
						>
						<button type="button" onclick={explainSelectedKnowledgeNodes}
							>Explain this connection</button
						>
					</div>
				{/if}
				{#if knowledge.selectedNodes.length}
					<button type="button" onclick={clearKnowledgeSelection}>Clear</button>
				{/if}
			</div>
		{/if}
		<form onsubmit={runReasoning}>
			<label class="sr-only" for="reasoning-query">Ask a reasoning question</label>
			<input
				id="reasoning-query"
				bind:value={knowledge.query}
				placeholder="What changed my view on…?"
			/>
			<button type="submit" disabled={knowledge.loading || !knowledge.query.trim()}>
				{knowledge.loading ? 'Tracing…' : 'Trace'}
			</button>
		</form>
		{#if knowledge.error}
			<p class="workbench-error">{knowledge.error}</p>
		{/if}
		{#if knowledge.result}
			<div class="reasoning-result" aria-live="polite">
				<p>{knowledge.result.answer}</p>
				<span>{Math.round(knowledge.result.confidence * 100)}% confidence</span>
				{#each knowledge.result.caveats as caveat (caveat)}
					<small>△ {caveat}</small>
				{/each}
				{#if knowledge.result.evidence.length}
					<details>
						<summary>{knowledge.result.evidence.length} evidence sources</summary>
						{#each knowledge.result.evidence as evidence (evidence.id)}
							<button class="evidence-link" type="button" onclick={() => evidenceMemory(evidence)}>
								<blockquote>{evidence.quote}</blockquote>
								<small>Open source memory</small>
							</button>
						{/each}
					</details>
				{/if}
				{#if knowledge.result.paths.length}
					<details>
						<summary>{knowledge.result.paths.length} reasoning paths</summary>
						{#each knowledge.result.paths as path (path.id)}
							<button
								class:active-path={knowledge.selectedPathID === path.id}
								class="reasoning-path"
								type="button"
								onclick={() => selectPath(path.id)}
							>
								<strong>{path.nodes.map((node) => node.label).join(' → ')}</strong>
								<small>{Math.round(path.confidence * 100)}% path confidence</small>
							</button>
						{/each}
					</details>
				{/if}
			</div>
		{/if}
		{#if knowledge.explanation}
			<div class="connection-explanation" aria-live="polite">
				<strong>Why this connects</strong>
				<p>{knowledge.explanation.explanation}</p>
				<span>{Math.round(knowledge.explanation.confidence * 100)}% path confidence</span>
				{#each knowledge.explanation.paths as path (path.id)}
					<button
						class="reasoning-path"
						class:active-path={knowledge.selectedPathID === path.id}
						type="button"
						onclick={() => selectPath(path.id)}
					>
						<strong>{path.nodes.map((node) => node.label).join(' → ')}</strong>
						<small>{Math.round(path.confidence * 100)}% path confidence</small>
					</button>
				{/each}
			</div>
		{/if}
		{#if knowledge.result?.suggestions.length}
			<div class="suggestions">
				<strong>Connections to review</strong>
				{#each knowledge.result.suggestions as edge (edge.id)}
					<div class="suggestion">
						<button class="explain" type="button" onclick={() => explain(edge)}>
							{edge.predicate.replaceAll('_', ' ')} · {Math.round(edge.confidence * 100)}%
						</button>
						{#if edge.rationale}<p>{edge.rationale}</p>{/if}
						{#if edge.counterEvidence}
							<small class="counter-evidence">△ {edge.counterEvidence}</small>
						{/if}
						<div>
							<button type="button" onclick={() => review(edge, 'confirm')}>Confirm</button>
							<button type="button" onclick={() => review(edge, 'dismiss')}>Dismiss</button>
						</div>
					</div>
				{/each}
			</div>
		{/if}
	</aside>

	<Sheet bind:open={vm.detailOpen}>
		<SheetContent side="right" class="brain-sheet">
			{#if vm.detailNode}
				<SheetHeader>
					<span class="brain-kind"
						>{vm.detailNode.kind === 'wikiPage' ? 'Source' : vm.detailNode.kind}</span
					>
					<SheetTitle>{vm.detailNode.title}</SheetTitle>
					<p class="brain-date">{fmtDate(vm.detailNode.createdAt)}</p>
				</SheetHeader>

				{#if vm.detailNode.tags?.length}
					<div class="brain-tags">
						{#each vm.detailNode.tags as tag (tag)}<span class="brain-tag">{tag}</span>{/each}
					</div>
				{/if}

				{#if vm.detailNode.kind === 'memory'}
					{#if vm.detail && isCardLoading(vm.detail)}
						<p class="brain-muted">Loading memory…</p>
					{:else if vm.detail && cardErrorMessage(vm.detail)}
						<p class="brain-err">{cardErrorMessage(vm.detail)}</p>
					{:else if vm.detail && cardValue(vm.detail)}
						<div class="brain-content">
							<MarkdownContent source={cardValue(vm.detail)?.content ?? ''} />
						</div>
					{/if}
				{:else}
					<p class="brain-muted">Source pages open in the vault.</p>
				{/if}
			{/if}
		</SheetContent>
	</Sheet>
</div>

<style>
	.brain-page {
		position: relative;
		width: 100%;
		height: calc(100dvh - 4rem);
		overflow: hidden;
		background: var(--lv-background-base, #070d1e);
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
		color: var(--lv-text-secondary, rgb(255 255 255 / 0.72));
		pointer-events: none;
	}
	.brain-overlay .err {
		color: var(--lv-danger, #ff6b6b);
	}
	.reasoning-workbench {
		position: absolute;
		right: 1rem;
		top: 5rem;
		z-index: 2;
		display: grid;
		width: min(25rem, calc(100vw - 2rem));
		max-height: calc(100% - 7rem);
		overflow: auto;
		gap: 0.85rem;
		padding: 1rem;
		border: 1px solid rgb(148 163 184 / 0.22);
		border-radius: 1rem;
		background: rgb(7 13 30 / 0.82);
		box-shadow: 0 1.5rem 4rem rgb(0 0 0 / 0.35);
		backdrop-filter: blur(18px);
		color: white;
	}
	.workbench-heading div {
		display: grid;
		gap: 0.15rem;
	}
	.workbench-heading span,
	.reasoning-result > span,
	.connection-explanation > span {
		color: rgb(203 213 225);
		font-size: 0.75rem;
	}
	.connection-picker {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		padding: 0.65rem;
		border: 1px solid rgb(103 232 249 / 0.24);
		border-radius: 0.7rem;
		background: rgb(8 47 73 / 0.32);
		font-size: 0.78rem;
		line-height: 1.4;
	}
	.connection-picker button {
		padding: 0.35rem 0.5rem;
	}
	.connection-picker > div {
		display: grid;
		gap: 0.45rem;
	}
	.connection-picker > div button {
		justify-self: start;
		color: #67e8f9;
	}
	.reasoning-workbench form {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 0.5rem;
	}
	.reasoning-workbench input,
	.reasoning-workbench button {
		border: 1px solid rgb(148 163 184 / 0.25);
		border-radius: 0.65rem;
		background: rgb(15 23 42 / 0.82);
		color: white;
		padding: 0.65rem 0.75rem;
	}
	.reasoning-workbench button:not(:disabled) {
		cursor: pointer;
	}
	.reasoning-workbench button:disabled {
		opacity: 0.5;
	}
	.reasoning-result,
	.connection-explanation,
	.suggestions {
		display: grid;
		gap: 0.55rem;
	}
	.reasoning-result p,
	.connection-explanation p {
		margin: 0;
		line-height: 1.45;
	}
	.reasoning-result small {
		color: rgb(253 186 116);
	}
	.reasoning-result blockquote {
		margin: 0.5rem 0;
		padding-left: 0.75rem;
		border-left: 2px solid #22d3ee;
		color: rgb(226 232 240);
	}
	.evidence-link,
	.reasoning-path {
		display: grid;
		width: 100%;
		gap: 0.3rem;
		margin-top: 0.45rem;
		text-align: left;
	}
	.evidence-link small {
		color: #67e8f9;
	}
	.reasoning-path.active-path {
		border-color: #fbbf24;
		box-shadow: 0 0 0 1px rgb(251 191 36 / 0.35);
	}
	.suggestion {
		display: grid;
		gap: 0.4rem;
		padding: 0.65rem;
		border: 1px solid rgb(148 163 184 / 0.18);
		border-radius: 0.75rem;
	}
	.suggestion > div {
		display: flex;
		gap: 0.4rem;
	}
	.suggestion .explain {
		text-align: left;
		color: #67e8f9;
	}
	.suggestion p,
	.suggestion .counter-evidence {
		margin: 0;
		font-size: 0.75rem;
		line-height: 1.4;
		color: rgb(203 213 225 / 0.78);
	}
	.suggestion .counter-evidence {
		color: #fbbf24;
	}
	.workbench-error {
		margin: 0;
		color: #fda4af;
		font-size: 0.8rem;
	}
	@media (max-width: 52rem) {
		.reasoning-workbench {
			top: auto;
			bottom: 1rem;
			max-height: 46%;
		}
	}
	.brain-hud {
		position: absolute;
		top: 1rem;
		left: 1rem;
		z-index: 2;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		pointer-events: none;
	}
	.brain-mode {
		display: flex;
		gap: 0.25rem;
		margin-top: 0.55rem;
		padding: 0.2rem;
		width: fit-content;
		border: 1px solid rgb(255 255 255 / 0.14);
		border-radius: 0.65rem;
		background: rgb(7 13 30 / 0.78);
		backdrop-filter: blur(12px);
		pointer-events: auto;
	}
	.brain-mode button {
		border: 0;
		border-radius: 0.45rem;
		background: transparent;
		padding: 0.35rem 0.55rem;
		color: rgb(203 213 225);
		font-size: 0.72rem;
		cursor: pointer;
	}
	.brain-mode button.active {
		background: rgb(14 116 144 / 0.62);
		color: white;
	}
	.brain-title {
		font-size: 1.1rem;
		font-weight: 600;
		color: var(--lv-text-primary, #fff);
	}
	.brain-sub {
		font-size: 0.8rem;
		color: var(--lv-text-secondary, rgb(255 255 255 / 0.6));
	}
	.brain-filters {
		position: absolute;
		top: 1rem;
		right: 1rem;
		z-index: 2;
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0.4rem;
		max-width: min(46rem, calc(100% - 2rem));
	}
	.brain-filters select,
	.brain-filters button {
		border: 1px solid rgb(255 255 255 / 0.15);
		border-radius: 0.6rem;
		background: rgb(7 13 30 / 0.82);
		padding: 0.45rem 0.65rem;
		font-size: 0.75rem;
		color: white;
		backdrop-filter: blur(12px);
	}
	.brain-filters.hidden {
		display: none;
	}
	.brain-filters button {
		cursor: pointer;
		color: var(--lv-primary, #00d4ff);
	}
	.brain-kind {
		font-size: 0.7rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--lv-primary, #00d4ff);
	}
	.brain-date {
		font-size: 0.8rem;
		color: var(--lv-text-secondary, rgb(255 255 255 / 0.6));
	}
	.brain-tags {
		margin: 0.75rem 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}
	.brain-tag {
		font-size: 0.72rem;
		padding: 0.1rem 0.5rem;
		border-radius: 999px;
		background: rgb(255 255 255 / 0.08);
		color: var(--lv-text-secondary, rgb(255 255 255 / 0.75));
	}
	.brain-content {
		margin-top: 0.5rem;
		max-height: calc(100dvh - 12rem);
		overflow-y: auto;
	}
	.brain-muted {
		margin-top: 1rem;
		font-size: 0.85rem;
		color: var(--lv-text-secondary, rgb(255 255 255 / 0.6));
	}
	.brain-err {
		margin-top: 1rem;
		font-size: 0.85rem;
		color: var(--lv-danger, #ff6b6b);
	}
</style>
