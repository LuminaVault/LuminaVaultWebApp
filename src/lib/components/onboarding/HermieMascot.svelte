<script lang="ts">
	/**
	 * Hermie, reacting.
	 *
	 * ## There is no Rive artboard
	 *
	 * Not in this repo and not in the iOS one. The `hermie` artboard the iOS
	 * `Resources/Hermie/README.md` describes was never exported, so both
	 * platforms render the still `mascot` art and animate it host-side: this
	 * component in CSS, `HermieMascotView` in SwiftUI. The seven state names
	 * and the motion each one describes come from that README, which stays the
	 * shared design brief whether or not a `.riv` ever exists.
	 *
	 * **If a real artboard ever lands**, the swap is this component's insides
	 * and nothing else: the state vocabulary (`$lib/onboarding/hermie-state`)
	 * and the reduced-motion gate are already the shape Rive wants — the
	 * `state` number input and the `isPlaying` boolean, one for one.
	 *
	 * Web should probably decline it anyway. `@rive-app/canvas` is roughly
	 * 60–90 KB gzipped plus a WASM instantiation before the first frame, for a
	 * 48-pixel mascot on the first authenticated paint, which is a page under a
	 * hard size budget (`e2e/bundle-budget.e2e.ts`). The CSS below is a few
	 * hundred bytes in a lazily-loaded chunk and costs nothing before it is
	 * needed. iOS pays no download for a bundled `.riv` and can reasonably
	 * decide differently; that asymmetry is the point, and it is fine — the
	 * character is defined by the README, not by the renderer.
	 *
	 * ## Cost
	 *
	 * Every reaction animates `transform` and `opacity` only, so a looping
	 * state stays on the compositor and costs no layout and no paint while the
	 * card sits on screen. Nothing here animates a colour, a shadow, a size or
	 * a position.
	 */
	import type { HermieState } from '$lib/onboarding/hermie-state';
	import { shouldReduceMotion } from '$lib/motion';

	let {
		state = 'idle',
		class: className = ''
	}: {
		state?: HermieState;
		/** Sizing classes for the image itself, e.g. `size-12`. */
		class?: string;
	} = $props();

	// Gated in markup as well as in the media query below, exactly as the old
	// `bob` was: a user who asked for stillness must get stillness even where
	// the query is unavailable, and must get a *still* mascot rather than a
	// slower one.
	const reduceMotion = $derived(shouldReduceMotion());
</script>

<span
	class="hermie shrink-0"
	class:hermie--motion={!reduceMotion}
	data-hermie={state}
	aria-hidden="true"
>
	<img src="/brand/mascot.webp" alt="" width="48" height="48" class="hermie__body {className}" />
</span>

<style>
	.hermie {
		position: relative;
		display: inline-flex;
	}

	.hermie__body {
		user-select: none;
		/* Sways and hops pivot on the ground, not on the middle of the body. */
		transform-origin: 50% 100%;
	}

	/* The decorations — sleep glyph, absorb ring, confetti — exist only for the
	   states that use them, and only when motion is allowed, so nothing of them
	   is ever left sitting statically on the page. */
	.hermie::before,
	.hermie::after {
		pointer-events: none;
		position: absolute;
		content: none;
	}

	/* idle — 3s breathing. Small enough to read as alive rather than as
	   something asking to be clicked. */
	@keyframes hermie-idle {
		0%,
		100% {
			transform: translateY(0) scaleY(1) rotate(-1deg);
		}
		50% {
			transform: translateY(-4px) scaleY(1.03) rotate(1deg);
		}
	}

	/* thinking — 1.6s pendulum sway about the feet. */
	@keyframes hermie-thinking {
		0%,
		100% {
			transform: translateY(-3px) rotate(-4deg);
		}
		50% {
			transform: translateY(-3px) rotate(4deg);
		}
	}

	/* happy — 2s: anticipation squash, stretch takeoff, rise, landing squash,
	   rest. Frame 0 and the final frame are the same pose, so the state can end
	   whenever the card stops holding it without a visible snap. */
	@keyframes hermie-happy {
		0% {
			transform: translateY(0) scale(1, 1);
		}
		12% {
			transform: translateY(2px) scale(1.08, 0.9);
		}
		24% {
			transform: translateY(-6px) scale(0.92, 1.12);
		}
		44% {
			transform: translateY(-40px) scale(1, 1);
		}
		62% {
			transform: translateY(0) scale(1.1, 0.88);
		}
		74% {
			transform: translateY(0) scale(0.97, 1.04);
		}
		86%,
		100% {
			transform: translateY(0) scale(1, 1);
		}
	}

	/* sad — 4s: slumped forward and down, breathing shallowly. */
	@keyframes hermie-sad {
		0%,
		100% {
			transform: translateY(6px) rotate(3deg) scale(0.98);
		}
		50% {
			transform: translateY(7px) rotate(3deg) scale(0.975);
		}
	}

	/* sleeping — 4.5s deep breathing with a lean. */
	@keyframes hermie-sleeping {
		0%,
		100% {
			transform: translateY(1px) rotate(-2deg) scaleY(0.99);
		}
		50% {
			transform: translateY(-2px) rotate(-2deg) scaleY(1.05);
		}
	}

	@keyframes hermie-zzz {
		0% {
			transform: translate(0, 0) scale(0.7);
			opacity: 0;
		}
		25% {
			opacity: 0.85;
		}
		100% {
			transform: translate(7px, -18px) scale(1.1);
			opacity: 0;
		}
	}

	/* learning — 1.2s absorb pulse. */
	@keyframes hermie-learning {
		0%,
		100% {
			transform: scale(1);
		}
		45% {
			transform: scale(1.05);
		}
	}

	@keyframes hermie-ripple {
		0% {
			transform: scale(0.7);
			opacity: 0.5;
		}
		100% {
			transform: scale(1.35);
			opacity: 0;
		}
	}

	/* celebrating — 0.9s: double hop with a wiggle, then settle. */
	@keyframes hermie-celebrating {
		0% {
			transform: translateY(0) rotate(0deg) scale(1);
		}
		15% {
			transform: translateY(-18px) rotate(-6deg) scale(1.04);
		}
		30% {
			transform: translateY(0) rotate(0deg) scale(0.96);
		}
		45% {
			transform: translateY(-18px) rotate(6deg) scale(1.04);
		}
		60% {
			transform: translateY(0) rotate(0deg) scale(0.97);
		}
		78% {
			transform: translateY(-4px) rotate(-3deg) scale(1.02);
		}
		100% {
			transform: translateY(0) rotate(0deg) scale(1);
		}
	}

	@keyframes hermie-confetti-left {
		0% {
			transform: translate(0, 0) scale(0.4);
			opacity: 0;
		}
		20% {
			opacity: 1;
		}
		100% {
			transform: translate(-17px, -22px) scale(1) rotate(140deg);
			opacity: 0;
		}
	}

	@keyframes hermie-confetti-right {
		0% {
			transform: translate(0, 0) scale(0.4);
			opacity: 0;
		}
		25% {
			opacity: 1;
		}
		100% {
			transform: translate(19px, -20px) scale(1) rotate(-160deg);
			opacity: 0;
		}
	}

	.hermie--motion[data-hermie='idle'] .hermie__body {
		animation: hermie-idle 3s ease-in-out infinite;
	}

	.hermie--motion[data-hermie='thinking'] .hermie__body {
		animation: hermie-thinking 1.6s ease-in-out infinite;
	}

	.hermie--motion[data-hermie='happy'] .hermie__body {
		animation: hermie-happy 2s cubic-bezier(0.33, 0, 0.2, 1) infinite;
	}

	.hermie--motion[data-hermie='sad'] .hermie__body {
		animation: hermie-sad 4s ease-in-out infinite;
	}

	.hermie--motion[data-hermie='sleeping'] .hermie__body {
		animation: hermie-sleeping 4.5s ease-in-out infinite;
	}

	.hermie--motion[data-hermie='learning'] .hermie__body {
		animation: hermie-learning 1.2s ease-in-out infinite;
	}

	.hermie--motion[data-hermie='celebrating'] .hermie__body {
		animation: hermie-celebrating 0.9s cubic-bezier(0.3, 0, 0.2, 1) infinite;
	}

	/* A single rising "z". One glyph reads as sleep; three read as clutter at
	   48 pixels. */
	.hermie--motion[data-hermie='sleeping']::after {
		content: 'z';
		top: -2px;
		right: -6px;
		font-size: 11px;
		font-weight: 700;
		line-height: 1;
		color: currentColor;
		opacity: 0;
		animation: hermie-zzz 4.5s ease-out infinite;
	}

	/* The absorb ring. A static circle whose transform and opacity move — the
	   border is painted once and then only composited. */
	.hermie--motion[data-hermie='learning']::before {
		content: '';
		inset: -6px;
		border: 2px solid currentColor;
		border-radius: 9999px;
		opacity: 0;
		animation: hermie-ripple 1.2s ease-out infinite;
	}

	/* Two confetti chips rather than a burst layer: at this size a dozen would
	   be noise, and each one is another composited element for nine tenths of a
	   second. */
	.hermie--motion[data-hermie='celebrating']::before,
	.hermie--motion[data-hermie='celebrating']::after {
		content: '';
		top: 45%;
		left: 45%;
		width: 5px;
		height: 5px;
		border-radius: 1px;
		background: currentColor;
		opacity: 0;
	}

	.hermie--motion[data-hermie='celebrating']::before {
		animation: hermie-confetti-left 0.9s ease-out infinite;
	}

	.hermie--motion[data-hermie='celebrating']::after {
		animation: hermie-confetti-right 0.9s ease-out infinite;
	}

	/*
	 * Stillness, not slowness. The markup gate above already withholds
	 * `hermie--motion`; this is the belt to that pair of braces, and it also
	 * removes the decorations so no lone "z" or ring is left frozen on screen.
	 */
	@media (prefers-reduced-motion: reduce) {
		.hermie__body {
			animation: none;
		}

		.hermie::before,
		.hermie::after {
			content: none;
			animation: none;
		}
	}
</style>
