<script lang="ts">
	import { Minus, TrendingDown, TrendingUp } from '@lucide/svelte';
	import DashboardCardShell from './DashboardCardShell.svelte';
	import type { RetrievalHealthResponse } from '#lib/dashboard/home-view-model.svelte.js';

	let {
		health = null,
		loading = false
	}: {
		health?: RetrievalHealthResponse | null;
		loading?: boolean;
	} = $props();

	const hitRatePct = $derived(health?.hitRate != null ? Math.round(health.hitRate * 100) : null);
	const trendMeta = $derived.by(() => {
		switch (health?.trend) {
			case 'improving':
				return { icon: TrendingUp, label: 'Improving', tone: 'text-emerald-500' };
			case 'declining':
				return { icon: TrendingDown, label: 'Declining', tone: 'text-amber-500' };
			default:
				return { icon: Minus, label: 'Steady', tone: 'text-muted-foreground' };
		}
	});
</script>

<DashboardCardShell title="Recall health" count="7 days" {loading}>
	{#if !health || hitRatePct == null}
		<p class="text-muted-foreground text-sm">
			No data yet — recall stats appear once your brain starts answering from memory.
		</p>
	{:else}
		{@const TrendIcon = trendMeta.icon}
		<div class="flex flex-col gap-2">
			<div class="flex items-baseline gap-2">
				<p class="text-3xl font-semibold tabular-nums">{hitRatePct}%</p>
				<span class="text-muted-foreground text-xs">hit rate</span>
			</div>
			<div class="flex items-center gap-2 text-sm {trendMeta.tone}">
				<TrendIcon class="size-4" />
				{trendMeta.label}
			</div>
			<p class="text-muted-foreground text-xs">
				{health.eventsCount.toLocaleString()} retrievals ·
				{#if health.leakCount > 0}
					<span class="text-amber-500"
						>{health.leakCount} open {health.leakCount === 1 ? 'leak' : 'leaks'}</span
					>
				{:else}
					no open leaks
				{/if}
			</p>
		</div>
	{/if}
</DashboardCardShell>
