<script lang="ts">
	import { Tween } from 'svelte/motion';
	import { resolveRoute } from '#lib/navigation/resolve-route.js';
	import type { Path } from '$app/types';
	import { powerLevelProgress } from '#lib/dashboard/format.js';
	import { shouldReduceMotion, springPresets } from '#lib/motion.js';

	let {
		powerLevel = null,
		powerXP = null,
		rankTitle = null,
		href = '/today/achievements'
	}: {
		powerLevel?: number | null;
		powerXP?: number | null;
		rankTitle?: string | null;
		href?: Path;
	} = $props();

	const target = $derived(
		powerLevel != null && powerXP != null ? powerLevelProgress(powerLevel, powerXP) : 0
	);
	const progressTween = new Tween(0, { ...springPresets.progress, duration: 620 });

	$effect(() => {
		// Assigning `.target` always tweens. `set` with a zero duration lands on
		// the same width without the bar sliding across to it.
		void progressTween.set(target, shouldReduceMotion() ? { duration: 0 } : undefined);
	});
</script>

<a href={resolveRoute(href)} class="lv-glass-card block p-5 transition-all hover:-translate-y-px">
	<div class="mb-2 flex items-center justify-between gap-3">
		<p class="text-primary text-xs font-semibold">Power level</p>
		{#if powerLevel != null}
			<p class="text-sm font-semibold">
				Lv.{powerLevel}{#if rankTitle}
					· {rankTitle}{/if}
			</p>
		{/if}
	</div>
	<div class="bg-muted/40 h-2.5 overflow-hidden rounded-full">
		<div
			class="h-full rounded-full bg-gradient-to-r from-[var(--lv-primary)] to-[var(--lv-accent,rgb(139_92_246))] shadow-[0_0_12px_rgb(0_212_255/0.45)] transition-[width]"
			style={`width: ${Math.max(4, progressTween.current * 100)}%`}
		></div>
	</div>
	{#if powerXP != null}
		<p class="text-muted-foreground mt-2 font-mono text-[11px]">
			{powerXP.toLocaleString()} XP
		</p>
	{/if}
</a>
