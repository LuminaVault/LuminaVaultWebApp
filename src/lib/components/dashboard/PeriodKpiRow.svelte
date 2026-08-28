<script lang="ts">
	import { resolveRoute } from '$lib/navigation/resolve-route';
	import type { Pathname } from '$app/types';
	import type { HomeSummaryResponse } from '$lib/dashboard/home-view-model.svelte';

	interface KpiTile {
		label: string;
		/** Where the figure comes from, checked against the route tree. */
		href: Pathname;
		value: number;
		delta: string | null;
	}

	let { home }: { home: HomeSummaryResponse | null } = $props();

	function delta(current: number, previous: number): string | null {
		if (previous === 0 && current === 0) return null;
		const diff = current - previous;
		if (diff === 0) return '0';
		return `${diff > 0 ? '+' : ''}${diff}`;
	}

	const tiles = $derived.by<KpiTile[]>(() => {
		const stats = home?.periodStats;
		return [
			{
				label: 'Done',
				href: '/today',
				value: stats?.done ?? 0,
				delta: delta(stats?.done ?? 0, stats?.previousDone ?? 0)
			},
			{
				label: 'Captures',
				href: '/memories',
				value: stats?.captures ?? 0,
				delta: delta(stats?.captures ?? 0, stats?.previousCaptures ?? 0)
			},
			{
				label: 'Skill runs',
				href: '/skills',
				value: stats?.skillRuns ?? 0,
				delta: delta(stats?.skillRuns ?? 0, stats?.previousSkillRuns ?? 0)
			},
			{
				label: 'Tokens',
				href: '/analytics',
				value: stats?.tokens ?? 0,
				delta: delta(stats?.tokens ?? 0, stats?.previousTokens ?? 0)
			}
		];
	});
</script>

<div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
	{#each tiles as tile (tile.label)}
		<a
			href={resolveRoute(tile.href)}
			class="lv-glass-card hover:border-primary/40 block p-4 transition-colors"
		>
			<p class="text-muted-foreground text-[10px] font-bold tracking-wide uppercase">
				{tile.label}
			</p>
			<p class="text-2xl font-black tabular-nums">{tile.value.toLocaleString()}</p>
			{#if tile.delta}
				<p class="text-primary mt-1 text-xs font-semibold">{tile.delta} vs prior</p>
			{/if}
		</a>
	{/each}
</div>
