<script lang="ts">
	import DashboardChart from '#lib/components/dashboard/DashboardChart.svelte';
	import DashboardCardShell from './DashboardCardShell.svelte';
	import type { HomeSummaryResponse } from '#lib/dashboard/home-view-model.svelte.js';
	import { cssVar } from '#lib/theme/css-var.js';

	let { home }: { home: HomeSummaryResponse | null } = $props();

	const series = $derived(home?.periodSeries ?? []);
	const labels = $derived(
		series.map((point) =>
			new Date(point.at).toLocaleString(undefined, {
				month: 'short',
				day: 'numeric',
				hour: home?.period === 'today' || home?.period === 'yesterday' ? 'numeric' : undefined
			})
		)
	);
	const values = $derived(series.map((point) => point.value));
	const primary = cssVar('--lv-primary-rgb', '101 220 229');
	const tick = cssVar('--lv-text-secondary', '#a8b5c3');
	const gridLine = cssVar('--lv-surface-stroke', '#34465b');
</script>

<DashboardCardShell title="Activity">
	{#if values.length === 0}
		<p class="text-muted-foreground text-sm">No activity in this window yet.</p>
	{:else}
		<DashboardChart
			type="bar"
			ariaLabel="Activity for the selected period"
			data={{
				labels,
				datasets: [
					{
						label: 'Activity',
						data: values,
						backgroundColor: `rgb(${primary} / 0.35)`,
						borderColor: `rgb(${primary})`,
						borderWidth: 1,
						borderRadius: 6
					}
				]
			}}
			options={{
				plugins: { legend: { display: false } },
				scales: {
					x: {
						ticks: { color: tick, maxRotation: 0, autoSkip: true, maxTicksLimit: 6 },
						grid: { display: false }
					},
					y: {
						ticks: { color: tick, precision: 0 },
						grid: { color: gridLine },
						beginAtZero: true
					}
				}
			}}
		/>
	{/if}
</DashboardCardShell>
