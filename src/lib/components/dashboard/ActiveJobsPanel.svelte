<script lang="ts">
	import type { Pathname } from '$app/types';
	import { Badge } from '$lib/components/ui/badge';
	import DashboardCardShell from './DashboardCardShell.svelte';
	import type { TaskDTO } from '$lib/dashboard/home-view-model.svelte';

	let {
		jobs = [],
		loading = false,
		href = '/studio'
	}: {
		jobs?: TaskDTO[];
		loading?: boolean;
		href?: Pathname;
	} = $props();
</script>

<DashboardCardShell title="Active jobs" {href} {loading}>
	{#if jobs.length === 0}
		<p class="text-muted-foreground text-sm">No active jobs — your agent is idle.</p>
	{:else}
		<ul class="flex flex-col gap-3">
			{#each jobs as job (job.id)}
				<li
					class="border-border/50 flex items-start justify-between gap-2 border-b pb-3 last:border-0 last:pb-0"
				>
					<div class="min-w-0">
						<p class="truncate text-sm font-semibold">{job.label}</p>
						<p class="text-muted-foreground truncate font-mono text-[11px]">{job.kind}</p>
					</div>
					<Badge variant="outline" class="shrink-0 capitalize">{job.state}</Badge>
				</li>
			{/each}
		</ul>
	{/if}
</DashboardCardShell>
