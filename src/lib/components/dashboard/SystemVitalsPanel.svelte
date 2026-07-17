<script lang="ts">
	import { formatTokenCount } from '$lib/dashboard/format';
	import type { HomeSummaryResponse } from '$lib/dashboard/home-view-model.svelte';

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

<section class="lv-glass-card p-5">
	<p class="text-primary mb-3 text-[11px] font-bold tracking-[0.16em]">SYSTEM VITALS</p>
	<div class="grid grid-cols-2 gap-3 {loading ? 'animate-pulse' : ''}">
		{#each vitals as vital (vital.label)}
			<div>
				<p class="text-xl font-black tabular-nums">{vital.value}</p>
				<p class="text-muted-foreground text-[10px] font-bold tracking-wide uppercase">
					{vital.label}
				</p>
			</div>
		{/each}
	</div>
</section>
