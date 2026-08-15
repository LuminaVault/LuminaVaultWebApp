<script lang="ts">
	import DashboardCardShell from '$lib/components/dashboard/DashboardCardShell.svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { cardValue } from '$lib/dashboard/card-state';
	import type { HomeViewModel } from '$lib/dashboard/home-view-model.svelte';

	let { vm }: { vm: HomeViewModel } = $props();

	const tasks = $derived(cardValue(vm.tasks) ?? []);
</script>

<DashboardCardShell title="Active tasks" description="Recent Hermes operations" state={vm.tasks}>
	{#if tasks.length === 0}
		<p class="text-muted-foreground text-sm">No active tasks right now.</p>
	{:else}
		<ul class="flex flex-col gap-3">
			{#each tasks as task (task.id)}
				<li
					class="border-border/60 flex items-start justify-between gap-2 border-b pb-3 last:border-0 last:pb-0"
				>
					<div class="min-w-0">
						<p class="truncate text-sm font-medium">{task.label}</p>
						<p class="text-muted-foreground truncate text-xs">{task.kind}</p>
					</div>
					<Badge variant="outline" class="shrink-0 capitalize">{task.state}</Badge>
				</li>
			{/each}
		</ul>
	{/if}
</DashboardCardShell>
