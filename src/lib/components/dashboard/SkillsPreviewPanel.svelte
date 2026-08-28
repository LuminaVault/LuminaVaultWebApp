<script lang="ts">
	import type { Pathname } from '$app/types';
	import DashboardCardShell from './DashboardCardShell.svelte';

	let {
		skills = [],
		skillsCount = null,
		loading = false,
		href = '/skills'
	}: {
		skills?: string[];
		skillsCount?: number | null;
		loading?: boolean;
		href?: Pathname;
	} = $props();
</script>

<DashboardCardShell title="Skills" count={skillsCount} {href} {loading} skeletonRows={1}>
	{#if skills.length === 0}
		<p class="text-muted-foreground text-sm">No skills yet — create one.</p>
	{:else}
		<div class="flex flex-wrap gap-2">
			{#each skills as name (name)}
				<span
					class="border-primary/30 bg-primary/10 text-primary rounded-full border px-2.5 py-1 text-xs font-semibold"
				>
					{name}
				</span>
			{/each}
		</div>
	{/if}
</DashboardCardShell>
