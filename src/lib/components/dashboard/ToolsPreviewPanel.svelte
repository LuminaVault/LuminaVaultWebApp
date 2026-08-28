<script lang="ts">
	import type { Pathname } from '$app/types';
	import DashboardCardShell from './DashboardCardShell.svelte';

	let {
		tools = [],
		count = 0,
		loading = false,
		href = '/skills'
	}: {
		tools?: string[];
		count?: number;
		loading?: boolean;
		href?: Pathname;
	} = $props();
</script>

<DashboardCardShell title="Tools" {count} {href} {loading} skeletonRows={1}>
	{#if tools.length === 0}
		<p class="text-muted-foreground text-sm">No extra tools installed yet.</p>
	{:else}
		<div class="flex flex-wrap gap-2">
			{#each tools as name (name)}
				<span
					class="border-primary/30 bg-primary/10 text-primary rounded-full border px-2.5 py-1 text-xs font-semibold"
				>
					{name}
				</span>
			{/each}
		</div>
	{/if}
</DashboardCardShell>
