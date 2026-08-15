<script lang="ts">
	import DashboardChart from '$lib/components/dashboard/DashboardChart.svelte';
	import type { HomeSummaryResponse } from '$lib/dashboard/home-view-model.svelte';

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
</script>

<section class="lv-glass-card p-5">
	<p class="text-primary mb-3 text-[11px] font-bold tracking-[0.16em]">ACTIVITY</p>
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
						backgroundColor: 'rgba(56, 189, 248, 0.35)',
						borderColor: 'rgb(56, 189, 248)',
						borderWidth: 1,
						borderRadius: 6
					}
				]
			}}
			options={{
				plugins: { legend: { display: false } },
				scales: {
					x: {
						ticks: { color: '#94a3b8', maxRotation: 0, autoSkip: true, maxTicksLimit: 6 },
						grid: { display: false }
					},
					y: {
						ticks: { color: '#94a3b8', precision: 0 },
						grid: { color: 'rgba(148,163,184,0.12)' },
						beginAtZero: true
					}
				}
			}}
		/>
	{/if}
</section>
