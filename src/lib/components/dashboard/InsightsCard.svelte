<script lang="ts">
	import DashboardCardShell from '$lib/components/dashboard/DashboardCardShell.svelte';
	import { cardValue } from '$lib/dashboard/card-state';
	import type { HomeViewModel } from '$lib/dashboard/home-view-model.svelte';

	let { vm }: { vm: HomeViewModel } = $props();

	const insights = $derived(cardValue(vm.insights) ?? []);
</script>

<DashboardCardShell title="Recent insights" description="What Lumina noticed" state={vm.insights}>
	{#if insights.length === 0}
		<p class="text-muted-foreground text-sm">
			No insights yet — check back after the next synthesis run.
		</p>
	{:else}
		<ul class="flex flex-col gap-3">
			{#each insights as insight (insight.id)}
				<li class="border-border/60 border-b pb-3 last:border-0 last:pb-0">
					<p class="text-sm font-medium">{insight.headline}</p>
					<p class="text-muted-foreground mt-1 line-clamp-2 text-xs">{insight.summary}</p>
				</li>
			{/each}
		</ul>
	{/if}
</DashboardCardShell>
