<script lang="ts">
	import DashboardCardShell from '$lib/components/dashboard/DashboardCardShell.svelte';
	import type { CardState } from '$lib/dashboard/card-state';
	import { cardValue } from '$lib/dashboard/card-state';
	import type { AnalyticsOverviewResponse } from '$lib/dashboard/home-view-model.svelte';

	let {
		state,
		title = 'Activity trend',
		description = 'AI requests · last 30 days'
	}: {
		state: CardState<AnalyticsOverviewResponse>;
		title?: string;
		description?: string;
	} = $props();

	const daily = $derived(cardValue(state)?.daily ?? []);
	const values = $derived(daily.map((point) => point.aiRequests));
	const total = $derived(values.reduce((sum, v) => sum + v, 0));

	// Inline SVG sparkline — no chart library. 100×32 viewBox, stretched to fit.
	const W = 100;
	const H = 32;
	const PAD = 2;

	const points = $derived.by(() => {
		if (values.length < 2) return '';
		const max = Math.max(...values, 1);
		const stepX = (W - PAD * 2) / (values.length - 1);
		return values
			.map(
				(v, i) =>
					`${(PAD + i * stepX).toFixed(2)},${(H - PAD - (v / max) * (H - PAD * 2)).toFixed(2)}`
			)
			.join(' ');
	});
	const areaPoints = $derived(points ? `${PAD},${H - PAD} ${points} ${W - PAD},${H - PAD}` : '');
</script>

<DashboardCardShell {title} {description} {state}>
	{#if values.length < 2}
		<p class="text-muted-foreground text-sm">Not enough activity yet — check back tomorrow.</p>
	{:else}
		<div class="flex flex-col gap-2">
			<p class="text-2xl font-semibold tabular-nums">
				{total.toLocaleString()}
				<span class="text-muted-foreground text-xs font-normal">requests</span>
			</p>
			<svg
				viewBox="0 0 {W} {H}"
				preserveAspectRatio="none"
				class="text-primary h-14 w-full"
				role="img"
				aria-label="AI requests per day, last {values.length} days"
			>
				<polygon points={areaPoints} fill="currentColor" opacity="0.12" />
				<polyline
					{points}
					fill="none"
					stroke="currentColor"
					stroke-width="1.5"
					stroke-linecap="round"
					stroke-linejoin="round"
					vector-effect="non-scaling-stroke"
				/>
			</svg>
		</div>
	{/if}
</DashboardCardShell>
