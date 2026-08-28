<script lang="ts">
	import type { Pathname } from '$app/types';
	import DashboardCardShell from './DashboardCardShell.svelte';
	import type { components } from '$lib/types/generated/api';

	type CronJob = components['schemas']['DashboardCronJobDTO'];

	let {
		jobs = [],
		count = 0,
		loading = false,
		href = '/studio'
	}: {
		jobs?: CronJob[];
		count?: number;
		loading?: boolean;
		href?: Pathname;
	} = $props();
</script>

<DashboardCardShell title="Crons" {count} {href} {loading}>
	{#if jobs.length === 0}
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
</DashboardCardShell>
