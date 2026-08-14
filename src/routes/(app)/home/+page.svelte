<script lang="ts">
	import { onMount } from 'svelte';
	import { fly } from 'svelte/transition';
	import ActiveJobsPanel from '$lib/components/dashboard/ActiveJobsPanel.svelte';
	import ActivityChartCard from '$lib/components/dashboard/ActivityChartCard.svelte';
	import ActivityFeedPanel from '$lib/components/dashboard/ActivityFeedPanel.svelte';
	import CommandCenterHero from '$lib/components/dashboard/CommandCenterHero.svelte';
	import CommandDeckPanel from '$lib/components/dashboard/CommandDeckPanel.svelte';
	import CronsPreviewPanel from '$lib/components/dashboard/CronsPreviewPanel.svelte';
	import MixDonutCard from '$lib/components/dashboard/MixDonutCard.svelte';
	import PeriodChipBar from '$lib/components/dashboard/PeriodChipBar.svelte';
	import PeriodKpiRow from '$lib/components/dashboard/PeriodKpiRow.svelte';
	import PowerProgressStrip from '$lib/components/dashboard/PowerProgressStrip.svelte';
	import RetrievalHealthTile from '$lib/components/dashboard/RetrievalHealthTile.svelte';
	import SkillsPreviewPanel from '$lib/components/dashboard/SkillsPreviewPanel.svelte';
	import SystemVitalsPanel from '$lib/components/dashboard/SystemVitalsPanel.svelte';
	import ToolsPreviewPanel from '$lib/components/dashboard/ToolsPreviewPanel.svelte';
	import { Button } from '$lib/components/ui/button';
	import { cardValue, isCardLoading } from '$lib/dashboard/card-state';
	import { createHomeViewModel } from '$lib/dashboard/home-view-model.svelte';
	import { createStagger, flyUp } from '$lib/motion';

	const vm = createHomeViewModel();

	const home = $derived(cardValue(vm.home));
	const usage = $derived(cardValue(vm.usage));
	const profile = $derived(cardValue(vm.profile));
	const tasks = $derived(cardValue(vm.tasks) ?? []);
	const activityItems = $derived(cardValue(vm.activity) ?? []);
	const retrievalHealth = $derived(cardValue(vm.retrievalHealth) ?? null);

	const tokenTotal = $derived(
		usage ? usage.llmTokensIn + usage.llmTokensOut : null
	);

	const activeJobs = $derived.by(() => {
		const fromHome = home?.activeJobs ?? [];
		if (fromHome.length > 0) return fromHome;
		return tasks.filter((t) => t.state === 'running' || t.state === 'queued');
	});

	const powerLevel = $derived(home?.powerLevel ?? profile?.powerLevel ?? null);
	const powerXP = $derived(home?.powerXP ?? profile?.powerXP ?? null);

	function rankTitle(level: number | null): string | null {
		if (level == null) return null;
		if (level < 10) return 'Spark';
		if (level < 50) return 'Synapse';
		if (level < 100) return 'Cortex';
		if (level < 250) return 'Neural Awakening';
		if (level < 500) return 'Mind Forge';
		return 'Singularity';
	}

	const deckActions = [
		{ href: '/chat', label: 'Ask Lumina', number: '01' },
		{ href: '/spaces', label: 'Spaces', number: '02' },
		{ href: '/skills', label: 'Skills', number: '03' },
		{ href: '/workflows', label: 'Jobs', number: '04' },
		{ href: '/insights', label: 'Insights', number: '05' },
		{ href: '/health', label: 'Health', number: '06' }
	] as const;

	onMount(() => {
		void vm.refresh();
	});

	async function refreshDashboard() {
		await vm.refresh();
	}

	const heroDelay = 40;
	const midDelay = 180;
	const lowerDelay = 300;
</script>

<div class="mx-auto flex max-w-6xl flex-col gap-5">
	<div class="flex items-center justify-between gap-3">
		<div>
			<p class="text-muted-foreground text-xs tracking-wide uppercase">Command Center</p>
			<h1 class="text-primary text-2xl font-semibold tracking-tight md:text-3xl lv-display">
				Hey {vm.displayName}
			</h1>
		</div>
		<Button
			variant="outline"
			class="border-primary/40"
			onclick={refreshDashboard}
			disabled={vm.isRefreshing}
		>
			{vm.isRefreshing ? 'Refreshing…' : 'Refresh'}
		</Button>
	</div>

	<PeriodChipBar period={vm.period} onchange={(next) => void vm.setPeriod(next)} />
	<PeriodKpiRow home={home ?? null} />

	<!-- Phone: stacked · md+: vitals | core | deck -->
	<section
		class="grid gap-4 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.2fr)_minmax(0,0.9fr)]"
		transition:flyUp={{ delay: heroDelay, y: 12 }}
	>
		<div class="order-2 md:order-1" transition:fly={{ delay: heroDelay + 40, y: 10, duration: 200 }}>
			<SystemVitalsPanel
				{home}
				{tokenTotal}
				loading={isCardLoading(vm.home)}
			/>
		</div>
		<div class="order-1 md:order-2" transition:flyUp={{ delay: heroDelay + 20 }}>
			<CommandCenterHero
				modelName={home?.primaryModel ?? null}
				providerName={home?.primaryProvider ?? null}
				agentOnline={home?.agentOnline ?? true}
				networkOnline={vm.isOnline}
				graphPreview={home?.graphPreview ?? null}
			/>
		</div>
		<div class="order-3" transition:fly={{ delay: heroDelay + 60, y: 10, duration: 200 }}>
			<CommandDeckPanel actions={[...deckActions]} />
		</div>
	</section>

	<div transition:flyUp={{ delay: midDelay }}>
		<PowerProgressStrip
			{powerLevel}
			{powerXP}
			rankTitle={rankTitle(powerLevel)}
		/>
	</div>

	<div
		class="grid gap-4 md:grid-cols-2"
		transition:flyUp={{ delay: createStagger(0, 40, lowerDelay) }}
	>
		<ActivityChartCard home={home ?? null} />
		<MixDonutCard home={home ?? null} />
	</div>

	<div
		class="grid gap-4 md:grid-cols-2 xl:grid-cols-4"
		transition:flyUp={{ delay: createStagger(1, 40, lowerDelay) }}
	>
		<ActiveJobsPanel
			jobs={activeJobs}
			loading={isCardLoading(vm.home) && activeJobs.length === 0}
		/>
		<CronsPreviewPanel
			jobs={home?.cronJobs ?? []}
			count={home?.cronJobsCount ?? home?.cronJobs?.length ?? 0}
			loading={isCardLoading(vm.home)}
		/>
		<SkillsPreviewPanel
			skills={home?.skills ?? []}
			skillsCount={home?.skillsCount ?? null}
			loading={isCardLoading(vm.home)}
		/>
		<ToolsPreviewPanel
			tools={home?.tools ?? []}
			count={home?.toolsCount ?? home?.tools?.length ?? 0}
			loading={isCardLoading(vm.home)}
		/>
	</div>

	<div
		class="grid gap-4 md:grid-cols-2"
		transition:flyUp={{ delay: createStagger(2, 40, lowerDelay) }}
	>
		<ActivityFeedPanel items={activityItems} loading={isCardLoading(vm.activity)} />
		<RetrievalHealthTile health={retrievalHealth} loading={isCardLoading(vm.retrievalHealth)} />
	</div>
</div>
