<script lang="ts">
	import { onMount } from 'svelte';
	import BrainStatsCard from '$lib/components/dashboard/BrainStatsCard.svelte';
	import HealthCard from '$lib/components/dashboard/HealthCard.svelte';
	import HomeSummaryCard from '$lib/components/dashboard/HomeSummaryCard.svelte';
	import InsightsCard from '$lib/components/dashboard/InsightsCard.svelte';
	import ProfileHudCard from '$lib/components/dashboard/ProfileHudCard.svelte';
	import TasksCard from '$lib/components/dashboard/TasksCard.svelte';
	import UsageCard from '$lib/components/dashboard/UsageCard.svelte';
	import { Button } from '$lib/components/ui/button';
	import { createHomeViewModel } from '$lib/dashboard/home-view-model.svelte';

	const vm = createHomeViewModel();

	const quickActions = [
		{ href: '/spaces', label: 'Spaces', icon: '/icons/tab/spaces.png' },
		{ href: '/brain', label: 'Brain', icon: '/icons/tab/visualsearch.png' },
		{ href: '/vault', label: 'Vault', icon: '/brand/winged-scroll-vault.png' },
		{ href: '/chat', label: 'Think', icon: '/icons/tab/think.png' },
		{ href: '/settings', label: 'Settings', icon: '/icons/tab/settings.png' }
	] as const;

	onMount(() => {
		void vm.refresh();
	});

	async function refreshDashboard() {
		await vm.refresh();
	}
</script>

<div class="mx-auto flex max-w-6xl flex-col gap-8">
	<section class="relative overflow-hidden rounded-2xl border border-primary/20 bg-black/20 p-6 md:p-8">
		<div
			class="pointer-events-none absolute inset-0 opacity-80"
			style="background:
				radial-gradient(ellipse 70% 60% at 85% 10%, rgb(0 212 255 / 0.14), transparent),
				radial-gradient(ellipse 60% 50% at 10% 90%, rgb(245 158 11 / 0.12), transparent);"
		></div>
		<div class="relative flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
			<img
				src="/brand/hermie-hero.png"
				alt="Hermie mascot"
				class="size-32 drop-shadow-[0_0_28px_rgb(0_212_255/0.45)] md:size-40"
			/>
			<div class="flex-1">
				<h1 class="text-primary text-3xl font-semibold tracking-tight md:text-4xl">
					Hey {vm.displayName}
				</h1>
				<p class="text-muted-foreground mt-2 max-w-prose text-sm leading-relaxed">
					Your second brain is online. Dashboard cards load independently — one failure won't
					blank the page.
				</p>
				<div class="mt-4 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
					<Button variant="outline" class="border-primary/40" onclick={refreshDashboard} disabled={vm.isRefreshing}>
						{vm.isRefreshing ? 'Refreshing…' : 'Refresh dashboard'}
					</Button>
				</div>
			</div>
		</div>
	</section>

	<section class="flex flex-col gap-3">
		<h2 class="text-lg font-semibold">Quick actions</h2>
		<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
			{#each quickActions as action (action.href)}
				<a
					href={action.href}
					class="border-border hover:border-primary/40 bg-card/70 flex items-center gap-3 rounded-xl border p-4 transition-colors"
				>
					<img src={action.icon} alt="" class="size-8" />
					<span class="font-medium">{action.label}</span>
				</a>
			{/each}
		</div>
	</section>

	<ProfileHudCard {vm} />

	<HomeSummaryCard {vm} />

	<div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
		<BrainStatsCard {vm} />
		<TasksCard {vm} />
		<InsightsCard {vm} />
		<UsageCard {vm} />
		<HealthCard {vm} />
	</div>
</div>
