<script lang="ts">
	import DashboardChart from '$lib/components/dashboard/DashboardChart.svelte';
	import type { HomeSummaryResponse } from '$lib/dashboard/home-view-model.svelte';

	let { home }: { home: HomeSummaryResponse | null } = $props();

	const mix = $derived(home?.periodMix);
	const values = $derived([
		mix?.captures ?? 0,
		mix?.jobs ?? 0,
		mix?.skills ?? 0,
		mix?.chats ?? 0
	]);
	const total = $derived(values.reduce((sum, value) => sum + value, 0));
</script>

<section class="lv-glass-card p-5">
	<p class="text-primary mb-3 text-[11px] font-bold tracking-[0.16em]">MIX</p>
	{#if total === 0}
		<p class="text-muted-foreground text-sm">Nothing to break down in this window.</p>
	{:else}
		<DashboardChart
			type="doughnut"
			ariaLabel="Activity mix for the selected period"
			data={{
				labels: ['Captures', 'Jobs', 'Skills', 'Chats'],
				datasets: [
					{
						data: values,
						backgroundColor: [
							'rgba(56, 189, 248, 0.85)',
							'rgba(251, 191, 36, 0.85)',
							'rgba(167, 139, 250, 0.85)',
							'rgba(52, 211, 153, 0.85)'
						],
						borderWidth: 0
					}
				]
			}}
			options={{
				plugins: {
					legend: {
						position: 'bottom',
						labels: { color: '#94a3b8', boxWidth: 10, font: { size: 11 } }
					}
				}
			}}
		/>
	{/if}
</section>
