<script lang="ts">
	import { onMount } from 'svelte';
	import { fly } from 'svelte/transition';
	import BrainStatsCard from '$lib/components/dashboard/BrainStatsCard.svelte';
	import HealthCard from '$lib/components/dashboard/HealthCard.svelte';
	import HomeSummaryCard from '$lib/components/dashboard/HomeSummaryCard.svelte';
	import InsightsCard from '$lib/components/dashboard/InsightsCard.svelte';
	import ProfileHudCard from '$lib/components/dashboard/ProfileHudCard.svelte';
	import TasksCard from '$lib/components/dashboard/TasksCard.svelte';
	import UsageCard from '$lib/components/dashboard/UsageCard.svelte';
	import { Button } from '$lib/components/ui/button';
	import { createHomeViewModel } from '$lib/dashboard/home-view-model.svelte';
	import { createStagger, flyUp } from '$lib/motion';

	const vm = createHomeViewModel();

	const quickActions = [
		{ href: '/spaces', label: 'Spaces', icon: '/icons/tab/spaces.webp' },
		{ href: '/chat', label: 'Think', icon: '/icons/tab/think.webp' },
		{ href: '/settings', label: 'Settings', icon: '/icons/tab/settings.webp' }
	] as const;

	onMount(() => {
		void vm.refresh();
	});

	async function refreshDashboard() {
		await vm.refresh();
	}

	// High-impact orchestrated entrance (one coordinated page load sequence)
	const heroDelay = 40;
	const quickDelayBase = 140;
	const profileDelay = 260;
	const cardsDelayBase = 380;
</script>

<div class="mx-auto flex max-w-6xl flex-col gap-8">
	<!-- Hero: first in the sequence -->
	<section
		class="relative overflow-hidden rounded-2xl border border-primary/20 bg-black/20 p-6 md:p-8"
		transition:flyUp={{ delay: heroDelay, y: 12 }}
	>
		<div
			class="pointer-events-none absolute inset-0 opacity-80"
			style="background:
				radial-gradient(ellipse 70% 60% at 85% 10%, rgb(0 212 255 / 0.14), transparent),
				radial-gradient(ellipse 60% 50% at 10% 90%, rgb(245 158 11 / 0.12), transparent);"
		></div>
		<div class="relative flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
			<img
				src="/brand/hermie-hero.webp"
				alt="Hermie mascot"
				class="size-32 drop-shadow-[0_0_28px_rgb(0_212_255/0.45)] md:size-40"
			/>
			<div class="flex-1">
				<h1 class="text-primary text-3xl font-semibold tracking-tight md:text-4xl lv-display">
					Hey {vm.displayName}
				</h1>
				<p class="text-muted-foreground mt-2 max-w-prose text-sm leading-relaxed">
					Your second brain is online. Dashboard cards load independently — one failure won't blank
					the page.
				</p>
				<div class="mt-4 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
					<Button
						variant="outline"
						class="border-primary/40"
						onclick={refreshDashboard}
						disabled={vm.isRefreshing}
					>
						{vm.isRefreshing ? 'Refreshing…' : 'Refresh dashboard'}
					</Button>
				</div>
			</div>
		</div>
	</section>

	<!-- Quick actions staggered -->
	<section
		class="flex flex-col gap-3"
		transition:fly={{ delay: quickDelayBase, y: 10, duration: 200 }}
	>
		<h2 class="text-lg font-semibold">Quick actions</h2>
		<div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
			{#each quickActions as action, i (action.href)}
				<a
					href={action.href}
					class="border-border hover:border-primary/40 bg-card/70 hover:lv-glow-cyan flex items-center gap-3 rounded-xl border p-4 transition-all hover:-translate-y-px"
					transition:flyUp={{ delay: createStagger(i, 60, quickDelayBase + 60) }}
				>
					<img src={action.icon} alt="" class="size-8" />
					<span class="font-medium">{action.label}</span>
				</a>
			{/each}
		</div>
	</section>

	<!-- Profile HUD -->
	<div transition:flyUp={{ delay: profileDelay }}>
		<ProfileHudCard {vm} />
	</div>

	<div transition:flyUp={{ delay: profileDelay + 70 }}>
		<HomeSummaryCard {vm} />
	</div>

	<!-- Main cards grid: the signature staggered reveal -->
	<div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
		<div transition:flyUp={{ delay: createStagger(0, 48, cardsDelayBase) }}>
			<BrainStatsCard {vm} />
		</div>
		<div transition:flyUp={{ delay: createStagger(1, 48, cardsDelayBase) }}>
			<TasksCard {vm} />
		</div>
		<div transition:flyUp={{ delay: createStagger(2, 48, cardsDelayBase) }}>
			<InsightsCard {vm} />
		</div>
		<div transition:flyUp={{ delay: createStagger(3, 48, cardsDelayBase) }}>
			<UsageCard {vm} />
		</div>
		<div transition:flyUp={{ delay: createStagger(4, 48, cardsDelayBase) }}>
			<HealthCard {vm} />
		</div>
	</div>
</div>
