<script lang="ts">
	import type { components } from '$lib/types/generated/api';

	type CronJob = components['schemas']['DashboardCronJobDTO'];

	let {
		jobs = [],
		count = 0,
		loading = false,
		href = '/workflows'
	}: {
		jobs?: CronJob[];
		count?: number;
		loading?: boolean;
		href?: string;
	} = $props();
</script>

<section class="lv-glass-card p-5">
	<div class="mb-3 flex items-center justify-between gap-2">
		<p class="text-primary text-[11px] font-bold tracking-[0.16em]">CRONS</p>
		<div class="flex items-center gap-2">
			<span class="text-muted-foreground font-mono text-xs font-bold">{count}</span>
			<a href={href} class="text-primary text-xs font-semibold">See all</a>
		</div>
	</div>

	{#if loading}
		<div class="space-y-2 animate-pulse">
			<div class="bg-muted/40 h-9 rounded-lg"></div>
			<div class="bg-muted/40 h-9 rounded-lg"></div>
		</div>
	{:else if jobs.length === 0}
		<p class="text-muted-foreground text-sm">No scheduled jobs yet.</p>
	{:else}
		<ul class="flex flex-col gap-3">
			{#each jobs as job (job.id)}
				<li class="border-border/50 border-b pb-3 last:border-0 last:pb-0">
					<p class="truncate text-sm font-semibold">{job.name ?? job.id}</p>
					<p class="text-muted-foreground font-mono text-[11px]">
						{job.schedule ?? 'schedule unknown'}
						{#if job.status}
							· {job.status}
						{/if}
					</p>
				</li>
			{/each}
		</ul>
	{/if}
</section>
