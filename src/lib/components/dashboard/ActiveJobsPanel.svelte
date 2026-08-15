<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import type { TaskDTO } from '$lib/dashboard/home-view-model.svelte';

	let {
		jobs = [],
		loading = false,
		href = '/workflows'
	}: {
		jobs?: TaskDTO[];
		loading?: boolean;
		href?: string;
	} = $props();
</script>

<section class="lv-glass-card p-5">
	<div class="mb-3 flex items-center justify-between gap-2">
		<p class="text-primary text-[11px] font-bold tracking-[0.16em]">ACTIVE JOBS</p>
		<a {href} class="text-primary text-xs font-semibold">See all</a>
	</div>

	{#if loading}
		<div class="space-y-2 animate-pulse">
			<div class="bg-muted/40 h-9 rounded-lg"></div>
			<div class="bg-muted/40 h-9 rounded-lg"></div>
		</div>
	{:else if jobs.length === 0}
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
</section>
