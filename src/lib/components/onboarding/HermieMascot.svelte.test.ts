/**
 * The seven reactions, as the browser actually computes them.
 *
 * `hermie-state.test.ts` proves which state we are in; this proves the state
 * reaches CSS. The distinction matters because the wiring is an attribute
 * selector against a dynamic value — exactly the kind of thing Svelte's unused
 * -selector pruning or a typo in a state name would silently break, leaving a
 * mascot that is in the right state and still standing perfectly still.
 */

import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import HermieMascot from './HermieMascot.svelte';
import { HERMIE_STATES, type HermieState } from '#lib/onboarding/hermie-state.js';

function mascot(container: HTMLElement): HTMLElement {
	const wrapper = container.querySelector<HTMLElement>('.hermie');
	if (!wrapper) throw new Error('no mascot rendered');
	return wrapper;
}

function body(container: HTMLElement): HTMLElement {
	const image = container.querySelector<HTMLElement>('.hermie__body');
	if (!image) throw new Error('no mascot image rendered');
	return image;
}

describe('HermieMascot', () => {
	it('breathes by default', async () => {
		const screen = await render(HermieMascot, {});
		expect(mascot(screen.container).dataset.hermie).toBe('idle');
	});

	it('puts the state on the element', async () => {
		const screen = await render(HermieMascot, { state: 'thinking' as HermieState });
		expect(mascot(screen.container).dataset.hermie).toBe('thinking');

		await screen.rerender({ state: 'celebrating' as HermieState });
		expect(mascot(screen.container).dataset.hermie).toBe('celebrating');
	});

	/// Everything in this file runs under `prefers-reduced-motion: no-preference`
	/// — the runner reports no preference and nothing here can emulate one — so
	/// these are all assertions about what happens when motion *is* allowed. The
	/// promise made to a reduced-motion user is asserted in
	/// `e2e/guided-start.e2e.ts`, which can emulate the preference, and which
	/// forces this class on to prove the stylesheet holds without it.
	it('opts into motion only when motion is allowed', async () => {
		const screen = await render(HermieMascot, { state: 'idle' as HermieState });
		// The second of the two gates. If it were keyed the wrong way round, this
		// is where it would show.
		expect(mascot(screen.container).classList.contains('hermie--motion')).toBe(true);
	});

	it('keeps the sizing classes it is handed', async () => {
		const screen = await render(HermieMascot, { state: 'idle' as HermieState, class: 'size-12' });
		expect(body(screen.container).classList.contains('size-12')).toBe(true);
	});

	/// Seven states, seven distinct running animations. An equality failure
	/// here means two states look the same, which is the one thing a reaction
	/// cannot afford.
	it('gives every state its own animation', async () => {
		const screen = await render(HermieMascot, { state: 'idle' as HermieState });
		const seen = new Map<HermieState, string>();

		for (const state of HERMIE_STATES) {
			await screen.rerender({ state });
			const name = getComputedStyle(body(screen.container)).animationName;
			expect(name, `${state} has no animation`).not.toBe('none');
			// Svelte namespaces component keyframes, so match on the suffix.
			expect(name, `${state} runs the wrong keyframes`).toContain(`hermie-${state}`);
			seen.set(state, name);
		}

		expect(new Set(seen.values()).size).toBe(HERMIE_STATES.length);
	});

	/// The decorations are scoped to the states that use them, so nothing is
	/// left sitting statically next to a mascot that is only breathing.
	it('shows a sleep glyph only while asleep', async () => {
		const screen = await render(HermieMascot, { state: 'idle' as HermieState });
		expect(getComputedStyle(mascot(screen.container), '::after').content).toBe('none');

		await screen.rerender({ state: 'sleeping' as HermieState });
		expect(getComputedStyle(mascot(screen.container), '::after').content).toContain('z');
	});

	it('throws confetti only while celebrating', async () => {
		const screen = await render(HermieMascot, { state: 'learning' as HermieState });
		// `learning` uses ::before for its absorb ring, so the *after* chip is
		// the one that proves the confetti is gated.
		expect(getComputedStyle(mascot(screen.container), '::after').content).toBe('none');

		await screen.rerender({ state: 'celebrating' as HermieState });
		const after = getComputedStyle(mascot(screen.container), '::after');
		expect(after.animationName).toContain('hermie-confetti-right');
	});
});
