<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import MetricTile from '$lib/components/parity/MetricTile.svelte';
	import PageHeader from '$lib/components/parity/PageHeader.svelte';
	import SectionPanel from '$lib/components/parity/SectionPanel.svelte';
	import StatePanel from '$lib/components/parity/StatePanel.svelte';
	import { parityEndpoints } from '$lib/parity/endpoints';
	import { formatDateTime } from '$lib/parity/format';
	import type { Insight, InsightListResponse } from '$lib/parity/types';
	import { session } from '$lib/stores/session.svelte';
	import { RefreshCw, X } from '@lucide/svelte';

	let insights = $state<Insight[]>([]);
	let latest = $state<Insight | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let dismissing = $state<string | null>(null);

	const sections = $derived(
		Array.from(new Set(insights.map((insight) => insight.section))).map((section) => ({
			section,
			count: insights.filter((insight) => insight.section === section).length
		}))
	);

	async function load() {
		loading = true;
		error = null;
		try {
			const response = await session.api.request<InsightListResponse>(
				parityEndpoints.insights.list({ limit: 80 })
			);
			insights = response.insights ?? [];
			try {
				latest = await session.api.request<Insight>(parityEndpoints.insights.latestSynthesis());
			} catch {
				latest = null;
			}
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load insights.';
		} finally {
			loading = false;
		}
	}

	async function dismiss(id: string) {
		dismissing = id;
		try {
			await session.api.request(parityEndpoints.insights.dismiss(id), { method: 'POST' });
			insights = insights.filter((insight) => insight.id !== id);
		} finally {
			dismissing = null;
		}
	}

	onMount(() => {
		void load();
	});
</script>

<div class="mx-auto flex max-w-6xl flex-col gap-6">
	<PageHeader
		title="Insights"
		description="Proactive findings, synthesis rows, patterns, contradictions, and connections from the same feed surfaced on iOS Home."
		endpoints={[
			'GET /v1/insights',
			'GET /v1/insights/synthesis/latest',
			'POST /v1/insights/{id}/dismiss'
		]}
	>
		<Button
			variant="outline"
			size="sm"
			class="gap-1"
			onclick={() => void load()}
			disabled={loading}
		>
			<RefreshCw class="size-3.5" />
			Refresh
		</Button>
	</PageHeader>

	<StatePanel
		{loading}
		{error}
		empty={insights.length === 0 && !latest}
		emptyTitle="No insights yet"
		onRetry={() => void load()}
	>
		<div class="grid gap-3 sm:grid-cols-3">
			<MetricTile label="Active insights" value={insights.length} />
			<MetricTile label="Sections" value={sections.length} />
			<MetricTile
				label="Latest synthesis"
				value={latest ? formatDateTime(latest.createdAt) : 'None'}
			/>
		</div>

		{#if latest}
			<article class="border-primary/30 bg-primary/5 rounded-lg border p-4">
				<div class="flex flex-wrap items-start justify-between gap-2">
					<div>
						<p class="text-muted-foreground text-xs">Latest synthesis</p>
						<h2 class="mt-1 text-lg font-semibold">{latest.headline}</h2>
					</div>
					<Badge variant="outline" class="capitalize">{latest.section.replaceAll('_', ' ')}</Badge>
				</div>
				<p class="text-muted-foreground mt-3 text-sm leading-relaxed">{latest.summary}</p>
			</article>
		{/if}

		<SectionPanel title="Sections">
			<div class="flex flex-wrap gap-2">
				{#each sections as item (item.section)}
					<Badge variant="secondary" class="capitalize"
						>{item.section.replaceAll('_', ' ')} · {item.count}</Badge
					>
				{/each}
			</div>
		</SectionPanel>

		<div class="grid gap-3 lg:grid-cols-2">
			{#each insights as insight (insight.id)}
				<article class="border-border/70 bg-card/40 rounded-lg border p-4">
					<div class="flex items-start justify-between gap-3">
						<div>
							<h2 class="font-medium">{insight.headline}</h2>
							<p class="text-muted-foreground mt-1 text-xs">
								{formatDateTime(insight.createdAt)}
							</p>
						</div>
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label="Dismiss insight"
							disabled={dismissing === insight.id}
							onclick={() => void dismiss(insight.id)}
						>
							<X class="size-3.5" />
						</Button>
					</div>
					<Badge variant="outline" class="mt-3 capitalize"
						>{insight.section.replaceAll('_', ' ')}</Badge
					>
					<p class="text-muted-foreground mt-3 text-sm leading-relaxed">{insight.summary}</p>
				</article>
			{/each}
		</div>
	</StatePanel>
</div>
