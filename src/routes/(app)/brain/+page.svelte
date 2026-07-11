<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import BrainGraphOverview from '$lib/components/parity/BrainGraphOverview.svelte';
	import MetricTile from '$lib/components/parity/MetricTile.svelte';
	import PageHeader from '$lib/components/parity/PageHeader.svelte';
	import SectionPanel from '$lib/components/parity/SectionPanel.svelte';
	import StatePanel from '$lib/components/parity/StatePanel.svelte';
	import { parityEndpoints } from '$lib/parity/endpoints';
	import { formatDateTime } from '$lib/parity/format';
	import type { MemoryEdgeKind, MemoryGraphResponse } from '$lib/parity/types';
	import { session } from '$lib/stores/session.svelte';
	import { RefreshCw } from '@lucide/svelte';

	const allKinds: MemoryEdgeKind[] = ['wikilink', 'tag', 'space', 'semantic', 'temporal'];

	let graph = $state<MemoryGraphResponse | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let includeWikiPages = $state(true);
	let limit = $state(200);
	let selectedKinds = $state<MemoryEdgeKind[]>(['wikilink', 'tag', 'space', 'semantic']);

	const endpoint = $derived(
		parityEndpoints.brain.graph({
			limit,
			includeWikiPages,
			kinds: selectedKinds
		})
	);

	async function loadGraph() {
		loading = true;
		error = null;
		try {
			graph = await session.api.request<MemoryGraphResponse>(endpoint);
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load the graph.';
		} finally {
			loading = false;
		}
	}

	function toggleKind(kind: MemoryEdgeKind) {
		selectedKinds = selectedKinds.includes(kind)
			? selectedKinds.filter((item) => item !== kind)
			: [...selectedKinds, kind];
	}

	onMount(() => {
		void loadGraph();
	});
</script>

<div class="mx-auto flex max-w-7xl flex-col gap-6">
	<PageHeader
		title="Brain"
		description="Desktop view of the same memory graph that powers the iOS Brain tab."
		endpoints={['GET /v1/memory/graph']}
	>
		<Button variant="outline" size="sm" class="gap-1" onclick={() => void loadGraph()} disabled={loading}>
			<RefreshCw class="size-3.5" />
			Refresh
		</Button>
	</PageHeader>

	<section class="flex flex-wrap items-end gap-3">
		<label class="flex flex-col gap-1 text-sm">
			<span class="text-muted-foreground text-xs">Limit</span>
			<input class="border-input bg-background h-8 w-24 rounded-lg border px-2" type="number" min="25" max="500" step="25" bind:value={limit} />
		</label>
		<label class="flex items-center gap-2 text-sm">
			<input type="checkbox" bind:checked={includeWikiPages} />
			Wiki pages
		</label>
		<div class="flex flex-wrap gap-2">
			{#each allKinds as kind (kind)}
				<button
					type="button"
					class="rounded-full border px-3 py-1 text-xs capitalize transition-colors {selectedKinds.includes(kind)
						? 'border-primary bg-primary/10 text-primary'
						: 'border-border text-muted-foreground'}"
					onclick={() => toggleKind(kind)}
				>
					{kind}
				</button>
			{/each}
		</div>
		<Button size="sm" onclick={() => void loadGraph()} disabled={loading}>Apply filters</Button>
	</section>

	<StatePanel {loading} {error} empty={!graph || graph.nodes.length === 0} onRetry={() => void loadGraph()}>
		{#if graph}
			<div class="grid gap-3 sm:grid-cols-3">
				<MetricTile label="Nodes" value={graph.nodes.length} />
				<MetricTile label="Edges" value={graph.edges.length} />
				<MetricTile label="Generated" value={formatDateTime(graph.generatedAt)} />
			</div>

			<BrainGraphOverview {graph} />

			<SectionPanel title="High-signal nodes" description="The first nodes returned by the server after graph shaping.">
				<div class="grid gap-2 lg:grid-cols-2">
					{#each graph.nodes.slice(0, 24) as node (node.id)}
						<div class="border-border/70 bg-card/40 rounded-lg border p-3">
							<div class="flex items-start justify-between gap-3">
								<p class="line-clamp-2 text-sm font-medium">{node.title}</p>
								<span class="rounded-full border border-border px-2 py-0.5 text-xs capitalize text-muted-foreground">
									{node.kind ?? 'memory'}
								</span>
							</div>
							{#if node.tags.length > 0}
								<p class="text-muted-foreground mt-2 truncate text-xs">{node.tags.slice(0, 6).join(', ')}</p>
							{/if}
						</div>
					{/each}
				</div>
			</SectionPanel>
		{/if}
	</StatePanel>
</div>
