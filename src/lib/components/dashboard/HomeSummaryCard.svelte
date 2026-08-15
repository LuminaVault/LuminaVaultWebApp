<script lang="ts">
	import DashboardCardShell from '$lib/components/dashboard/DashboardCardShell.svelte';
	import { cardValue } from '$lib/dashboard/card-state';
	import type { HomeViewModel } from '$lib/dashboard/home-view-model.svelte';

	let { vm }: { vm: HomeViewModel } = $props();

	const home = $derived(cardValue(vm.home));

	const tiles = $derived([
		{ label: 'Skills', value: home?.skillsCount },
		{ label: 'Jobs', value: home?.jobsCount },
		{ label: 'Reminders', value: home?.remindersCount },
		{ label: 'Tasks', value: home?.todosCount },
		{ label: 'Projects', value: home?.projectsCount },
		{ label: 'Insights', value: home?.insightsCount }
	]);
</script>

<DashboardCardShell
	title="Your infra brain"
	description="Live counts from the server"
	state={vm.home}
>
	<div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
		{#each tiles as tile (tile.label)}
			<div class="border-border/60 bg-muted/30 rounded-lg border p-3">
				<p class="text-lg font-bold tabular-nums">{tile.value ?? '—'}</p>
				<p class="text-muted-foreground text-xs">{tile.label}</p>
			</div>
		{/each}
	</div>
	{#if home?.activeProfileName}
		<p class="text-muted-foreground mt-3 text-xs">
			Active profile: <span class="text-primary">{home.activeProfileName}</span>
		</p>
	{/if}
</DashboardCardShell>
