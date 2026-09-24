<script lang="ts">
	import DashboardCardShell from './DashboardCardShell.svelte';
	import { formatTokenCount } from '#lib/dashboard/format.js';
	import type { HomeSummaryResponse } from '#lib/dashboard/home-view-model.svelte.js';

	let {
		home = null,
		tokenTotal = null,
		loading = false
	}: {
		home?: HomeSummaryResponse | null;
		tokenTotal?: number | null;
		loading?: boolean;
	} = $props();

	function fmt(n: number | undefined | null): string {
		if (n == null) return '—';
		return formatTokenCount(n);
	}

	const vitals = $derived([
		{ label: 'Skills', value: fmt(home?.skillsCount) },
		{ label: 'Active', value: fmt(home?.activeJobsCount) },
		{ label: 'Memories', value: fmt(home?.memoriesTotal) },
		{ label: 'Today', value: fmt(home?.memoriesToday) },
		{ label: 'Sessions', value: fmt(home?.sessionsCount) },
		{ label: 'Streak', value: home ? `${home.streakDays}d` : '—' },
		{ label: 'Tokens', value: tokenTotal == null ? '—' : formatTokenCount(tokenTotal) },
		{ label: 'Badges', value: fmt(home?.badgesEarned) }
	]);
</script>

<DashboardCardShell title="At a glance" {loading} skeletonRows={4}>
	<div class="grid grid-cols-2 gap-3">
		{#each vitals as vital (vital.label)}
			<div>
				<p class="text-xl font-black tabular-nums">{vital.value}</p>
				<p class="text-muted-foreground text-[10px] font-bold tracking-wide uppercase">
					{vital.label}
				</p>
			</div>
		{/each}
	</div>
</DashboardCardShell>
