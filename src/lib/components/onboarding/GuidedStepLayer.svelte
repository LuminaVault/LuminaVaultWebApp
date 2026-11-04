<script lang="ts">
	/**
	 * The spotlight: a hole over the real control, and Hermie next to it.
	 *
	 * No tour library. A tour library buys a step machine we already have in
	 * `guided-start-reducer.ts`, a focus trap we must not have, and a second
	 * opinion about when a step is finished — which here is the server's word
	 * and nobody else's. What is actually needed is a rectangle and a bubble.
	 *
	 * ## Why the hole is a box-shadow
	 *
	 * One absolutely-positioned element the size of the target, with a
	 * 9999px spread shadow, dims everything except itself. No SVG mask, no
	 * four-div scrim, and — crucially — `pointer-events: none` on the whole
	 * layer, so the button being taught is still a button. Tapping it is the
	 * entire point of the step; an overlay that swallowed the click would make
	 * the step unfinishable.
	 *
	 * ## Why it does not trap focus
	 *
	 * `role="dialog"` without `aria-modal`, and nothing that pulls focus back.
	 * The control being taught has to stay reachable by keyboard, so this is
	 * deliberately not modal to assistive technology. Focus moves to Skip once,
	 * on open, so the step announces itself and Escape has somewhere obvious to
	 * be pressed from; after that the user can Tab straight into the composer.
	 *
	 * ## Missing target
	 *
	 * Home renders the composer asynchronously and `/chat` mounts its composer
	 * after a navigation, so the element is routinely absent for a few hundred
	 * milliseconds. A missing target shows the bubble with no hole (dimming a
	 * page we cannot point at would be worse than not dimming it) and keeps
	 * looking for a few seconds.
	 */
	import {
		GUIDED_START_SKIP_LABEL,
		type GuideTarget,
		type GuidedStepId
	} from '#lib/onboarding/guided-start-steps.js';
	import { hermieState } from '#lib/onboarding/hermie-state.js';
	import HermieMascot from './HermieMascot.svelte';
	import { onMount } from 'svelte';

	let {
		target,
		stepId,
		line,
		onskip,
		stepLabel
	}: {
		/** Matched against `[data-guide="…"]` on the real control. */
		target: GuideTarget;
		/**
		 * Which step is open. Only Hermie needs it: a step being open *is*
		 * `thinking`, and step 2 is `learning`. The same table the card uses
		 * decides which — the bubble does not get its own opinion.
		 */
		stepId: GuidedStepId;
		/** Hermie's line; also the bubble's accessible name. */
		line: string;
		onskip: () => void;
		/** e.g. "Step 2 of 3", read before the line. */
		stepLabel?: string;
	} = $props();

	// The layer only ever exists with a step open, so the rest of the context
	// is knowably absent: no celebration, no failed save, no refusal.
	const hermie = $derived(hermieState({ activeStepId: stepId }));

	interface Hole {
		top: number;
		left: number;
		width: number;
		height: number;
	}

	/** Breathing room between the hole and its outline. */
	const PADDING = 8;
	/** How long to keep looking for a target that has not mounted yet. */
	const SEARCH_TIMEOUT_MS = 5_000;
	const SEARCH_INTERVAL_MS = 200;

	let hole = $state<Hole | null>(null);
	let viewport = $state({ width: 0, height: 0 });
	let skipButton = $state<HTMLButtonElement | null>(null);

	function findTarget(): HTMLElement | null {
		return document.querySelector<HTMLElement>(`[data-guide="${CSS.escape(target)}"]`);
	}

	function measure(): HTMLElement | null {
		viewport = { width: window.innerWidth, height: window.innerHeight };
		const element = findTarget();
		if (!element) {
			hole = null;
			return null;
		}
		const rect = element.getBoundingClientRect();
		// A zero-size box is a target that exists but is not laid out yet —
		// treat it as absent rather than punching a hole at 0×0.
		if (rect.width === 0 && rect.height === 0) {
			hole = null;
			return element;
		}
		hole = {
			top: rect.top - PADDING,
			left: rect.left - PADDING,
			width: rect.width + PADDING * 2,
			height: rect.height + PADDING * 2
		};
		return element;
	}

	onMount(() => {
		let frame = 0;
		let observed: HTMLElement | null = null;
		const resizeObserver = new ResizeObserver(() => schedule());

		// rAF, not a timeout: the measurement has to land in the same frame the
		// browser paints, or the hole lags the page by a visible step during a
		// scroll.
		function schedule(): void {
			if (frame) return;
			frame = requestAnimationFrame(() => {
				frame = 0;
				attach(measure());
			});
		}

		function attach(element: HTMLElement | null): void {
			if (element === observed) return;
			if (observed) resizeObserver.unobserve(observed);
			observed = element;
			if (element) resizeObserver.observe(element);
		}

		attach(measure());
		skipButton?.focus();

		// Capture phase, so a scroll inside any container — not just the window
		// — re-measures. Home's feed and the chat thread are both scroll boxes.
		window.addEventListener('scroll', schedule, true);
		window.addEventListener('resize', schedule);

		// Keep looking for a target that has not mounted yet, then stop: an
		// interval that runs for the life of the step would outlive its use.
		const startedAt = Date.now();
		const search = setInterval(() => {
			if (hole || Date.now() - startedAt > SEARCH_TIMEOUT_MS) {
				clearInterval(search);
				return;
			}
			attach(measure());
		}, SEARCH_INTERVAL_MS);

		function onKeydown(event: KeyboardEvent): void {
			if (event.key !== 'Escape') return;
			event.preventDefault();
			onskip();
		}
		window.addEventListener('keydown', onKeydown);

		return () => {
			if (frame) cancelAnimationFrame(frame);
			clearInterval(search);
			resizeObserver.disconnect();
			window.removeEventListener('scroll', schedule, true);
			window.removeEventListener('resize', schedule);
			window.removeEventListener('keydown', onKeydown);
		};
	});

	const BUBBLE_WIDTH = 288;
	const GAP = 12;

	/**
	 * Below the hole when there is room, above it when there is not, and
	 * clamped to the viewport either way. With no hole at all it sits at the
	 * bottom centre, out of the way of whatever we failed to find.
	 */
	const bubblePosition = $derived.by(() => {
		if (!hole || viewport.height === 0) {
			return {
				left: Math.max(16, (viewport.width - BUBBLE_WIDTH) / 2),
				top: null as number | null
			};
		}
		const below = hole.top + hole.height + GAP;
		const fitsBelow = below + 140 < viewport.height;
		const top = fitsBelow ? below : Math.max(16, hole.top - GAP - 140);
		const left = Math.min(
			Math.max(16, hole.left + hole.width / 2 - BUBBLE_WIDTH / 2),
			Math.max(16, viewport.width - BUBBLE_WIDTH - 16)
		);
		return { left, top };
	});
</script>

<!--
	`pointer-events: none` on the layer is load-bearing, not a detail: the
	control under the hole must stay clickable for the step to be completable.
	Only the bubble opts back in.
-->
<div class="pointer-events-none fixed inset-0 z-[70]">
	{#if hole}
		<div
			class="lv-guide-hole absolute rounded-xl"
			style="top:{hole.top}px; left:{hole.left}px; width:{hole.width}px; height:{hole.height}px"
			aria-hidden="true"
		></div>
	{/if}

	<div
		role="dialog"
		aria-live="polite"
		aria-label={stepLabel ? `${stepLabel}. ${line}` : line}
		class="border-border bg-popover text-popover-foreground pointer-events-auto absolute flex w-72 items-start gap-3 rounded-2xl border p-3 shadow-xl"
		style="left:{bubblePosition.left}px; {bubblePosition.top === null
			? 'bottom: 24px;'
			: `top:${bubblePosition.top}px;`}"
	>
		<HermieMascot state={hermie} crop="head" class="size-10" />
		<div class="flex min-w-0 flex-1 flex-col gap-2">
			{#if stepLabel}
				<p class="text-muted-foreground text-[11px] font-medium">{stepLabel}</p>
			{/if}
			<p class="text-sm leading-snug">{line}</p>
			<div class="flex justify-end">
				<button
					bind:this={skipButton}
					type="button"
					class="text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded-md px-2 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none"
					onclick={onskip}
				>
					{GUIDED_START_SKIP_LABEL}
				</button>
			</div>
		</div>
	</div>
</div>

<style>
	/*
	 * One element, one enormous spread shadow: everything outside the box is
	 * dimmed, everything inside it is untouched. Cheaper than an SVG mask and
	 * it composites on the GPU, which matters because this moves on every
	 * scroll frame.
	 */
	.lv-guide-hole {
		box-shadow: 0 0 0 9999px rgb(0 0 0 / 0.55);
		outline: 2px solid rgb(255 255 255 / 0.55);
		outline-offset: 0;
		transition: none;
	}

	@media (prefers-reduced-motion: no-preference) {
		.lv-guide-hole {
			transition:
				top 120ms ease-out,
				left 120ms ease-out,
				width 120ms ease-out,
				height 120ms ease-out;
		}
	}
</style>
