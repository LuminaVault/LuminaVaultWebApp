<script lang="ts">
	/**
	 * "Get started with Hermie" — the persistent checklist at the top of Home.
	 *
	 * A card, not a tour. An auto-triggered tour completes at roughly a quarter
	 * the rate of the same steps launched from a checklist, and one that runs
	 * before the user has any data teaches nothing they can act on. So this
	 * sits there, survives a reload, and each row launches a short step when
	 * the user decides to take it.
	 *
	 * Pure presentation: it fetches nothing and owns no step. Everything it
	 * shows arrives as props and every action leaves as a callback, so the
	 * whole card can be rendered in a story or a test with three plain objects
	 * and no server. The store (`$lib/onboarding/guided-start.svelte.ts`) is
	 * what Home hands it.
	 *
	 * Hermie is the still `/brand/mascot.webp`, not the Rive artboard: the
	 * shipped `lumina_anims.riv` is idle-only, so a runtime here would pay for
	 * itself with nothing. The reactions are host-side — this gentle idle bob,
	 * and the spotlight bubble next door.
	 */
	import {
		GUIDED_START_COMPLETION_LINE,
		GUIDED_START_HEADLINE,
		GUIDED_START_STEPS,
		type GuidedStepId
	} from '$lib/onboarding/guided-start-steps';
	import type { GuidedStartProgress } from '$lib/onboarding/guided-start-reducer';
	import { shouldReduceMotion } from '$lib/motion';
	import { Button } from '$lib/components/ui/button';
	import { Check, X } from '@lucide/svelte';
	import { onMount } from 'svelte';

	let {
		progress,
		activeStepId = null,
		blockedMessage = null,
		celebrating = false,
		saveFailed = null,
		onstart,
		ondismiss,
		onshown
	}: {
		progress: GuidedStartProgress;
		/** The step whose spotlight is open, if any. At most one, ever. */
		activeStepId?: GuidedStepId | null;
		/** Step 2's refusal when nothing is pending. */
		blockedMessage?: string | null;
		celebrating?: boolean;
		/**
		 * Set when a dismiss or a reopen could not be saved. The optimistic flip
		 * has already been put back; this only supplies the words.
		 */
		saveFailed?: string | null;
		onstart: (stepId: GuidedStepId) => void;
		ondismiss: () => void;
		/** Fired once on mount, for `guided_start_card_shown`. */
		onshown?: () => void;
	} = $props();

	const reduceMotion = $derived(shouldReduceMotion());

	// `onMount`, not `$effect`: the card is shown once, and an effect that
	// reads a callback prop re-fires whenever the parent re-creates it.
	onMount(() => onshown?.());
</script>

<section
	class="lv-glass-card relative flex flex-col gap-3 rounded-2xl p-4"
	aria-labelledby="guided-start-headline"
>
	<button
		type="button"
		class="text-muted-foreground hover:text-foreground focus-visible:ring-ring absolute top-3 right-3 rounded-md p-1 transition-colors focus-visible:ring-2 focus-visible:outline-none"
		onclick={ondismiss}
		aria-label="Dismiss getting started"
	>
		<X class="size-4" aria-hidden="true" />
	</button>

	<div class="flex items-center gap-3 pr-8">
		<img
			src="/brand/mascot.webp"
			alt=""
			width="48"
			height="48"
			class="size-12 shrink-0 select-none"
			class:bob={!reduceMotion}
		/>
		<div class="min-w-0">
			<h2 id="guided-start-headline" class="text-base font-semibold tracking-tight">
				{GUIDED_START_HEADLINE}
			</h2>
			<p class="text-muted-foreground text-xs">
				{progress.completed} of {progress.total}
			</p>
		</div>
	</div>

	<ol class="flex flex-col gap-1">
		{#each GUIDED_START_STEPS as step, index (step.id)}
			{@const done = progress.done[step.id]}
			{@const active = activeStepId === step.id}
			<li class="flex items-center gap-3 rounded-lg px-1 py-1.5 {active ? 'bg-muted/40' : ''}">
				<span
					class="flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium
						{done
						? 'border-primary bg-primary text-primary-foreground'
						: 'border-border text-muted-foreground'}"
					aria-hidden="true"
				>
					{#if done}
						<Check class="size-3.5" />
					{:else}
						{index + 1}
					{/if}
				</span>

				<span
					class="min-w-0 flex-1 truncate text-sm"
					class:text-muted-foreground={done}
					class:line-through={done}
				>
					{step.title}
					{#if done}<span class="sr-only"> — done</span>{/if}
				</span>

				{#if !done}
					<Button
						variant={active ? 'secondary' : 'outline'}
						size="sm"
						onclick={() => onstart(step.id)}
					>
						{active ? 'Showing…' : 'Start'}
					</Button>
				{/if}
			</li>
		{/each}
	</ol>

	{#if blockedMessage}
		<!-- An empty compile latches nothing, so step 2 says why instead of
		     spotlighting a button that could not finish the step. -->
		<p class="text-muted-foreground text-xs" role="status">{blockedMessage}</p>
	{/if}

	{#if celebrating || progress.completed === progress.total}
		<!-- Also the resting state of a finished card that Settings brought
		     back for this session, where `celebrating` is already false. -->
		<p class="text-sm font-medium" role="status">{GUIDED_START_COMPLETION_LINE}</p>
	{/if}

	{#if saveFailed}
		<p class="text-destructive text-xs" role="alert">
			Couldn't save that — {saveFailed}
		</p>
	{/if}
</section>

<style>
	/*
	 * A 4px drift over six seconds. Small enough to read as breathing rather
	 * than as something asking to be clicked, and gated in markup on
	 * `shouldReduceMotion()` as well as here, so the class never lands on a
	 * user who asked for stillness even if the media query is unavailable.
	 */
	@keyframes guided-bob {
		0%,
		100% {
			transform: translateY(0);
		}
		50% {
			transform: translateY(-4px);
		}
	}

	.bob {
		animation: guided-bob 6s ease-in-out infinite;
	}

	@media (prefers-reduced-motion: reduce) {
		.bob {
			animation: none;
		}
	}
</style>
