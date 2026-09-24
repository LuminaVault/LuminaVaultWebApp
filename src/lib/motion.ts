/**
 * LuminaVault motion primitives
 * Svelte 5 native + CSS. No external "motion" library.
 * Focus: high-impact staggered entrances, springy interactions, respectful reduced-motion.
 *
 * Usage examples:
 *   import { createStagger, flyUp, springHover } from '#lib/motion.js';
 *   <div transition:flyUp={{ delay: createStagger(i) }} >
 */
import { prefersReducedMotion } from 'svelte/motion';
import { cubicOut, quintOut } from 'svelte/easing';
import type { TransitionConfig } from 'svelte/transition';

export const MOTION = {
	fast: 120,
	base: 220,
	slow: 380,
	staggerStep: 55,
	/** Ambient aurora/constellation drift loop (ms). Matches --lv-motion-drift. */
	drift: 28000,
	/** Capture-lifecycle node pulse (ms). Matches --lv-motion-pulse. */
	pulse: 2400
} as const;

/** Respect OS setting centrally. Use in transition params. */
export function shouldReduceMotion(): boolean {
	return prefersReducedMotion.current;
}

/** Calculate staggered delay for lists/grids. High-impact page load pattern. */
export function createStagger(
	index: number,
	step: number = MOTION.staggerStep,
	base: number = 0
): number {
	return base + index * step;
}

/** Gentle fly-up entrance (preferred for cards, messages). */
export function flyUp(
	node: HTMLElement,
	params: { delay?: number; duration?: number; y?: number } = {}
): TransitionConfig {
	if (shouldReduceMotion()) {
		return { duration: 0 };
	}
	const { delay = 0, duration = MOTION.base, y = 18 } = params;
	return {
		delay,
		duration,
		easing: cubicOut,
		css: (t) => {
			const p = 1 - t;
			return `transform: translateY(${p * y}px); opacity: ${t};`;
		}
	};
}

/** Subtle scale + fade (good for modals, emphasis). */
export function scaleFade(
	node: HTMLElement,
	params: { delay?: number; duration?: number; startScale?: number } = {}
): TransitionConfig {
	if (shouldReduceMotion()) return { duration: 0 };
	const { delay = 0, duration = MOTION.base, startScale = 0.96 } = params;
	return {
		delay,
		duration,
		easing: quintOut,
		css: (t) => {
			const s = startScale + (1 - startScale) * t;
			return `transform: scale(${s}); opacity: ${t};`;
		}
	};
}

/** Directional slide for chat: positive x = from right (user). */
export function slideInX(
	node: HTMLElement,
	params: { delay?: number; duration?: number; x?: number } = {}
): TransitionConfig {
	if (shouldReduceMotion()) return { duration: 0 };
	const { delay = 0, duration = MOTION.base, x = 24 } = params;
	return {
		delay,
		duration,
		easing: cubicOut,
		css: (t) => {
			const p = 1 - t;
			return `transform: translateX(${p * x}px); opacity: ${t};`;
		}
	};
}

/** Tiny spring-like hover lift helper (attach to style or use with Spring in component). */
export const hoverLift = {
	transition:
		'transform var(--lv-motion-fast) cubic-bezier(0.2, 0, 0, 1), box-shadow var(--lv-motion-base) ease',
	'&:hover': {
		transform: 'translateY(-1px)'
	}
};

/** Throttled scroll helper for chat threads — avoids jitter during SSE tokens. */
export function scheduleThrottledScroll(
	anchor: HTMLElement | null,
	options: { force?: boolean; throttleMs?: number } = {}
): void {
	if (!anchor) return;
	const throttleMs = options.throttleMs ?? 180;
	const prev = (anchor as HTMLElement & { __lvScrollAt?: number }).__lvScrollAt ?? 0;
	const now = performance.now();
	// A smooth scroll is motion the user did not ask for, and `scrollIntoView`
	// has no stylesheet gate either — `scroll-behavior` in CSS would be
	// overridden by this argument, not the other way round.
	const behavior: ScrollBehavior = options.force && !shouldReduceMotion() ? 'smooth' : 'auto';
	if (options.force || now - prev >= throttleMs) {
		(anchor as HTMLElement & { __lvScrollAt?: number }).__lvScrollAt = now;
		anchor.scrollIntoView({ behavior, block: 'end' });
		return;
	}
	window.setTimeout(
		() => {
			(anchor as HTMLElement & { __lvScrollAt?: number }).__lvScrollAt = performance.now();
			anchor.scrollIntoView({ behavior: 'auto', block: 'end' });
		},
		throttleMs - (now - prev)
	);
}

/** Spring-friendly defaults for svelte/motion Spring usage in components. */
export const springPresets = {
	soft: { stiffness: 0.1, damping: 0.8, precision: 0.001 },
	snappy: { stiffness: 0.22, damping: 0.7, precision: 0.001 },
	progress: { stiffness: 0.08, damping: 0.65, precision: 0.001 }
} as const;
