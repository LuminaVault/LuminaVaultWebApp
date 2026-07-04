<script lang="ts">
	import { Tween } from 'svelte/motion';
	import DashboardCardShell from '$lib/components/dashboard/DashboardCardShell.svelte';
	import { cardValue } from '$lib/dashboard/card-state';
	import { powerLevelProgress } from '$lib/dashboard/format';
	import type { HomeViewModel } from '$lib/dashboard/home-view-model.svelte';
	import { springPresets } from '$lib/motion';

	let { vm }: { vm: HomeViewModel } = $props();

	const profile = $derived(cardValue(vm.profile));

	// Springy animated progress for luminous conic ring
	const targetProgress = $derived(
		profile ? powerLevelProgress(profile.powerLevel, profile.powerXP) : 0
	);
	const progressTween = new Tween(0, { ...springPresets.progress, duration: 620 });

	$effect(() => {
		progressTween.target = targetProgress;
	});

	const displayProgress = $derived(progressTween.current);
</script>

<DashboardCardShell title="Power level" description="Player profile HUD" state={vm.profile}>
	<div class="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
		<div
			class="relative grid size-28 place-items-center rounded-full"
			style={`background: conic-gradient(var(--lv-primary) ${displayProgress * 100}%, rgb(255 255 255 / 0.08) 0)`}
		>
			<div
				class="bg-card grid size-[4.5rem] place-items-center rounded-full border border-primary/30 transition-transform"
			>
				<span class="text-primary text-3xl font-black tabular-nums"
					>{profile?.powerLevel ?? '—'}</span
				>
			</div>
		</div>

		<div class="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-4">
			<div class="bg-muted/40 rounded-lg p-3 text-center">
				<p class="text-xl font-bold tabular-nums">{profile?.skillsCount ?? '—'}</p>
				<p class="text-muted-foreground text-xs">Skills</p>
			</div>
			<div class="bg-muted/40 rounded-lg p-3 text-center">
				<p class="text-xl font-bold tabular-nums">{profile?.jobsCount ?? '—'}</p>
				<p class="text-muted-foreground text-xs">Jobs</p>
			</div>
			<div class="bg-muted/40 rounded-lg p-3 text-center">
				<p class="text-xl font-bold tabular-nums">{profile?.sessionsCount ?? '—'}</p>
				<p class="text-muted-foreground text-xs">Sessions</p>
			</div>
			<div class="bg-muted/40 rounded-lg p-3 text-center">
				<p class="text-xl font-bold tabular-nums">{profile?.badgesEarned ?? '—'}</p>
				<p class="text-muted-foreground text-xs">Badges</p>
			</div>
		</div>
	</div>
	{#if profile}
		<p class="text-muted-foreground mt-3 text-xs">{profile.powerXP.toLocaleString()} XP total</p>
	{/if}
</DashboardCardShell>
