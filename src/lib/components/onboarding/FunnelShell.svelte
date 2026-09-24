<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { progressFraction, type FunnelStep } from '#lib/onboarding/funnel.js';
	import { ArrowLeft } from '@lucide/svelte';

	type Props = {
		step: FunnelStep;
		title: string;
		subtitle?: string;
		/** Omitted on screens that advance themselves, like the processing beat. */
		actionLabel?: string;
		actionDisabled?: boolean;
		onAction?: () => void;
		onBack?: () => void;
		children: Snippet;
	};

	let {
		step,
		title,
		subtitle,
		actionLabel,
		actionDisabled = false,
		onAction,
		onBack,
		children
	}: Props = $props();

	const percent = $derived(Math.round(progressFraction(step) * 100));
</script>

<div class="mx-auto flex min-h-dvh max-w-xl flex-col px-4 py-6 sm:px-6">
	<div class="flex items-center gap-3">
		{#if onBack}
			<Button variant="ghost" size="icon-sm" onclick={onBack} aria-label="Back">
				<ArrowLeft class="size-4" />
			</Button>
		{/if}
		<!-- A native progress element so assistive tech reads the position out,
		     rather than a div that only looks like a bar. -->
		<progress
			class="h-1 w-full appearance-none overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-border/60 [&::-webkit-progress-value]:bg-primary [&::-moz-progress-bar]:bg-primary"
			value={percent}
			max="100"
			aria-label="Setup progress"
		>
			{percent}%
		</progress>
	</div>

	<div class="flex flex-1 flex-col justify-center py-10">
		<h1 class="lv-display text-2xl font-semibold text-balance sm:text-3xl">{title}</h1>
		{#if subtitle}
			<p class="text-muted-foreground mt-3 text-sm">{subtitle}</p>
		{/if}

		<div class="mt-8">
			{@render children()}
		</div>
	</div>

	{#if actionLabel}
		<div class="pb-[env(safe-area-inset-bottom)]">
			<Button class="w-full" size="lg" disabled={actionDisabled} onclick={onAction}>
				{actionLabel}
			</Button>
		</div>
	{/if}
</div>
