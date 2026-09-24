/**
 * The card's half of the mascot: turning props into a state, and turning a
 * rising `completed` count into the one reaction the props cannot express.
 *
 * The truth table itself is enumerated in `hermie-state.test.ts`. What is left
 * to prove here is that the card asks the table at all, and that the `happy`
 * window opens on an edge and closes by itself.
 */

import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import GuidedStartCard from './GuidedStartCard.svelte';
import { progressOf, type GuidedStartSnapshot } from '#lib/onboarding/guided-start-reducer.js';
import { HERMIE_HAPPY_MS } from '#lib/onboarding/hermie-state.js';

function progress(over: Partial<GuidedStartSnapshot> = {}) {
	return progressOf({
		firstCaptureCompleted: false,
		firstKBCompileCompleted: false,
		firstQueryCompleted: false,
		...over
	});
}

function props(over: Record<string, unknown> = {}) {
	return {
		progress: progress(),
		activeStepId: null,
		blockedMessage: null,
		celebrating: false,
		saveFailed: null,
		onstart: () => {},
		ondismiss: () => {},
		...over
	};
}

function state(container: HTMLElement): string | undefined {
	return container.querySelector<HTMLElement>('.hermie')?.dataset.hermie;
}

describe('GuidedStartCard — Hermie', () => {
	it('breathes on a fresh card', async () => {
		const screen = await render(GuidedStartCard, props());
		expect(state(screen.container)).toBe('idle');
	});

	it('thinks while a step is open, and learns during step 2', async () => {
		const screen = await render(GuidedStartCard, props({ activeStepId: 'save_memory' }));
		expect(state(screen.container)).toBe('thinking');

		await screen.rerender(props({ activeStepId: 'sync_learn' }));
		expect(state(screen.container)).toBe('learning');
	});

	it('slumps for a refusal and for a failed save', async () => {
		const screen = await render(GuidedStartCard, props({ blockedMessage: 'Save something first' }));
		expect(state(screen.container)).toBe('sad');

		await screen.rerender(props({ saveFailed: 'the network' }));
		expect(state(screen.container)).toBe('sad');
	});

	it('celebrates at the end', async () => {
		const screen = await render(GuidedStartCard, props({ celebrating: true }));
		expect(state(screen.container)).toBe('celebrating');
	});

	/// Mounting onto work that was already done is not news. A card that
	/// congratulated every returning user for a step they finished last week
	/// would be the obvious way to get this wrong.
	it('does not congratulate the progress it was born with', async () => {
		const screen = await render(
			GuidedStartCard,
			props({ progress: progress({ firstCaptureCompleted: true }) })
		);
		expect(state(screen.container)).toBe('idle');
	});

	/// The normal completion path: the latch flips while the spotlight is still
	/// open, and the reward has to beat the step it rewards.
	it('is happy when a step completes under an open spotlight, then settles', async () => {
		const screen = await render(GuidedStartCard, props({ activeStepId: 'save_memory' }));
		expect(state(screen.container)).toBe('thinking');

		await screen.rerender(
			props({
				activeStepId: 'save_memory',
				progress: progress({ firstCaptureCompleted: true })
			})
		);
		expect(state(screen.container)).toBe('happy');

		// And it ends by itself, back to the step that is still open.
		await expect
			.poll(() => state(screen.container), { timeout: HERMIE_HAPPY_MS + 2_000 })
			.toBe('thinking');
	});

	it('lets the celebration outrank the completion that triggered it', async () => {
		const screen = await render(
			GuidedStartCard,
			props({ progress: progress({ firstCaptureCompleted: true, firstKBCompileCompleted: true }) })
		);

		await screen.rerender(
			props({
				celebrating: true,
				progress: progress({
					firstCaptureCompleted: true,
					firstKBCompileCompleted: true,
					firstQueryCompleted: true
				})
			})
		);
		expect(state(screen.container)).toBe('celebrating');
	});
});
