/**
 * The funnel's navigation and its memory.
 *
 * Two classes of failure matter here. Navigation that runs off either end
 * would either trap someone on the last screen or throw on the first, and the
 * step list is the only thing standing between a twelve-screen flow and a
 * dead end. Storage that throws — private windows, cleared site data, embedded
 * webviews — must never be what stops someone finishing signup, so every read
 * has to produce usable answers rather than propagate the failure.
 *
 * Named `.svelte.test.ts` for the same reason `src/lib/vault/export.svelte.test.ts`
 * is: that suffix is this project's selector for "run against a real DOM".
 * `localStorage` does not exist in the node-environment `server` project.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	EMPTY_ANSWERS,
	FUNNEL_STEPS,
	clearAnswers,
	hasCompletedFunnel,
	isFunnelStep,
	markFunnelCompleted,
	nextStep,
	previousStep,
	progressFraction,
	readAnswers,
	stepIndex,
	writeAnswers
} from './funnel';

afterEach(() => {
	localStorage.clear();
	vi.restoreAllMocks();
});

describe('funnel navigation', () => {
	it('walks every step exactly once, start to finish', () => {
		const walked: string[] = [];
		let step: (typeof FUNNEL_STEPS)[number] | null = FUNNEL_STEPS[0];
		while (step) {
			walked.push(step);
			step = nextStep(step);
		}
		expect(walked).toEqual([...FUNNEL_STEPS]);
	});

	it('ends rather than looping', () => {
		expect(nextStep(FUNNEL_STEPS[FUNNEL_STEPS.length - 1])).toBeNull();
	});

	it('has nowhere to go back to from the first step', () => {
		expect(previousStep(FUNNEL_STEPS[0])).toBeNull();
	});

	it('reverses cleanly', () => {
		expect(previousStep('goal')).toBe('welcome');
		expect(nextStep('welcome')).toBe('goal');
	});

	it('reports progress from a non-zero start to a full finish', () => {
		// A progress bar that starts empty reads as "nothing has happened yet"
		// on a screen the user is already looking at.
		expect(progressFraction(FUNNEL_STEPS[0])).toBeGreaterThan(0);
		expect(progressFraction(FUNNEL_STEPS[FUNNEL_STEPS.length - 1])).toBe(1);
	});

	it('rejects a step that is not in the list', () => {
		expect(isFunnelStep('goal')).toBe(true);
		expect(isFunnelStep('not-a-step')).toBe(false);
		expect(stepIndex('welcome')).toBe(0);
	});
});

describe('answers', () => {
	it('round-trips what the user picked', () => {
		writeAnswers({
			goal: 'captureIdeas',
			painPoints: ['scatteredNotes', 'genericReplies'],
			agreedCards: [0, 2],
			sources: ['photos']
		});

		expect(readAnswers()).toEqual({
			goal: 'captureIdeas',
			painPoints: ['scatteredNotes', 'genericReplies'],
			agreedCards: [0, 2],
			sources: ['photos']
		});
	});

	it('starts empty when nothing has been stored', () => {
		expect(readAnswers()).toEqual(EMPTY_ANSWERS);
	});

	it('survives corrupted storage instead of throwing into the first screen', () => {
		localStorage.setItem('lv_onboarding_answers', '{not json');
		expect(readAnswers()).toEqual(EMPTY_ANSWERS);
	});

	it('discards values of the wrong shape rather than trusting them', () => {
		// Anything could be in storage — an older build, a half-written value,
		// someone editing devtools. The screens index into these arrays.
		localStorage.setItem(
			'lv_onboarding_answers',
			JSON.stringify({
				goal: 42,
				painPoints: 'nope',
				agreedCards: ['x', 1],
				sources: [null, 'photos']
			})
		);

		expect(readAnswers()).toEqual({
			goal: null,
			painPoints: [],
			agreedCards: [1],
			sources: ['photos']
		});
	});

	it('does not throw when storage itself is unavailable', () => {
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new Error('storage disabled');
		});
		vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
			throw new Error('storage disabled');
		});

		expect(() => writeAnswers(EMPTY_ANSWERS)).not.toThrow();
		expect(readAnswers()).toEqual(EMPTY_ANSWERS);
	});

	it('clears', () => {
		writeAnswers({ ...EMPTY_ANSWERS, goal: 'justCurious' });
		clearAnswers();
		expect(readAnswers()).toEqual(EMPTY_ANSWERS);
	});
});

describe('completion', () => {
	it('is false before the funnel has been finished', () => {
		expect(hasCompletedFunnel()).toBe(false);
	});

	it('latches once finished', () => {
		markFunnelCompleted();
		expect(hasCompletedFunnel()).toBe(true);
	});

	it('fails open when storage cannot be read', () => {
		// The alternative is trapping a user in onboarding forever, which is
		// worse than showing the funnel one time too few.
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new Error('storage disabled');
		});
		expect(hasCompletedFunnel()).toBe(true);
	});
});
