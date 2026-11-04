<script lang="ts">
	import DashboardChart from '#lib/components/dashboard/DashboardChart.svelte';
	import DashboardCardShell from './DashboardCardShell.svelte';
	import type { HomeSummaryResponse } from '#lib/dashboard/home-view-model.svelte.js';
	import { cssVar } from '#lib/theme/css-var.js';

	let { home }: { home: HomeSummaryResponse | null } = $props();

	const mix = $derived(home?.periodMix);
	const values = $derived([mix?.captures ?? 0, mix?.jobs ?? 0, mix?.skills ?? 0, mix?.chats ?? 0]);
	const total = $derived(values.reduce((sum, value) => sum + value, 0));
	// The recap series tokens: four hues that stay apart in both modes.
	const slices = [
		cssVar('--lv-recap-captures', '#67e8f9'),
		cssVar('--lv-recap-asked', '#fbbf24'),
		cssVar('--lv-recap-reviewed', '#c4b5fd'),
		cssVar('--lv-recap-learned', '#34d399')
	];
	const legend = cssVar('--lv-text-secondary', '#a8b5c3');
</script>

<DashboardCardShell title="Mix">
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
						backgroundColor: slices,
						borderWidth: 0
					}
				]
			}}
			options={{
				plugins: {
					legend: {
						position: 'bottom',
						labels: { color: legend, boxWidth: 10, font: { size: 11 } }
					}
				}
			}}
		/>
	{/if}
</DashboardCardShell>
