/**
 * The mascot truth table.
 *
 * `hermieState` is total over a small finite domain — four values of
 * `activeStepId` times five booleans, 128 inputs — so it is enumerated here
 * rather than sampled. The named cases above the sweep say what each rule is
 * *for*; the sweep says the rules hold everywhere, including in the
 * combinations nobody thought to name.
 */

import { describe, expect, it } from 'vitest';
import {
	HERMIE_HAPPY_MS,
	HERMIE_STATES,
	hermieState,
	hermieStateForCard,
	type HermieContext,
	type HermieState
} from './hermie-state';
import type { GuidedStepId } from './guided-start-steps';
import { progressOf, type GuidedStartSnapshot } from './guided-start-reducer';

const STEPS: readonly (GuidedStepId | null)[] = [null, 'save_memory', 'sync_learn', 'ask'];

const FLAGS = ['celebrating', 'saveFailed', 'blocked', 'justCompleted', 'allDone'] as const;
type Flag = (typeof FLAGS)[number];

/** Every input the function accepts. 4 × 2^5 = 128. */
function everyContext(): HermieContext[] {
	const contexts: HermieContext[] = [];
	for (const activeStepId of STEPS) {
		for (let mask = 0; mask < 1 << FLAGS.length; mask += 1) {
			const context: HermieContext = { activeStepId };
			FLAGS.forEach((flag: Flag, index) => {
				context[flag] = Boolean(mask & (1 << index));
			});
			contexts.push(context);
		}
	}
	return contexts;
}

function snapshot(over: Partial<GuidedStartSnapshot> = {}): GuidedStartSnapshot {
	return {
		firstCaptureCompleted: false,
		firstKBCompileCompleted: false,
		firstQueryCompleted: false,
		...over
	};
}

describe('the vocabulary', () => {
	/// Parity guard. These seven names are `HermieMascotState` on iOS, spelled
	/// identically on purpose — a rename on one platform must break here.
	it('is exactly the seven iOS states', () => {
		expect([...HERMIE_STATES]).toEqual([
			'idle',
			'thinking',
			'happy',
			'sad',
			'sleeping',
			'learning',
			'celebrating'
		]);
	});

	it('holds `happy` for one cycle of its animation', () => {
		expect(HERMIE_HAPPY_MS).toBe(2_000);
	});
});

describe('hermieState', () => {
	it('breathes when there is nothing to react to', () => {
		expect(hermieState()).toBe('idle');
		expect(hermieState({})).toBe('idle');
		expect(hermieState({ activeStepId: null })).toBe('idle');
	});

	it('thinks while a step is open', () => {
		expect(hermieState({ activeStepId: 'save_memory' })).toBe('thinking');
		expect(hermieState({ activeStepId: 'ask' })).toBe('thinking');
	});

	/// The one deliberate refinement of the iOS wizard notes, argued in the
	/// module header: step 2 hands Hermie something to read, which is what
	/// `learning` is. Same input on both platforms.
	it('learns while step 2 is open', () => {
		expect(hermieState({ activeStepId: 'sync_learn' })).toBe('learning');
	});

	it('is happy for a completion', () => {
		expect(hermieState({ justCompleted: true })).toBe('happy');
	});

	it('rests happy on a finished card', () => {
		expect(hermieState({ allDone: true })).toBe('happy');
	});

	it('is sad for a failed save and for a refusal', () => {
		expect(hermieState({ saveFailed: true })).toBe('sad');
		expect(hermieState({ blocked: true })).toBe('sad');
	});

	it('celebrates at the end', () => {
		expect(hermieState({ celebrating: true })).toBe('celebrating');
	});

	/// `sleeping` is in the vocabulary and has a CSS reaction, but the wizard
	/// never produces it — on either platform. If this starts failing, someone
	/// gave it a trigger without saying so.
	it('never sleeps for anything the wizard can say', () => {
		expect(everyContext().map(hermieState)).not.toContain('sleeping');
	});
});

describe('precedence', () => {
	/// The third latch flipping sets `celebrating` *and* raises `completed`.
	/// The payoff has to win, or the end of the wizard is a small hop.
	it('celebrating beats a completion landing with it', () => {
		expect(hermieState({ celebrating: true, justCompleted: true })).toBe('celebrating');
	});

	it('celebrating beats an open step, a refusal and a failed save', () => {
		expect(
			hermieState({
				celebrating: true,
				activeStepId: 'ask',
				blocked: true,
				saveFailed: true,
				allDone: true
			})
		).toBe('celebrating');
	});

	/// The card is showing `role="alert"` text at that moment. A bouncing
	/// mascot next to an error contradicts the card. The failure also persists
	/// until it is cleared; the reward would have lasted two seconds.
	it('a failed save beats a completion', () => {
		expect(hermieState({ saveFailed: true, justCompleted: true })).toBe('sad');
	});

	/// This is the *normal* path, not an edge: a step completes while its own
	/// spotlight is open. A reward that lost to the step it rewards would never
	/// be seen at all.
	it('a completion beats the step that is open', () => {
		expect(hermieState({ justCompleted: true, activeStepId: 'save_memory' })).toBe('happy');
		expect(hermieState({ justCompleted: true, activeStepId: 'sync_learn' })).toBe('happy');
	});

	it('a completion beats a refusal', () => {
		expect(hermieState({ justCompleted: true, blocked: true })).toBe('happy');
	});

	/// Step 2's refusal is shown *instead of* opening a spotlight, so this pair
	/// should not occur — but if it ever does, the "no" is the newer news.
	it('a refusal beats an open step', () => {
		expect(hermieState({ blocked: true, activeStepId: 'ask' })).toBe('sad');
	});

	it('an open step beats a finished card', () => {
		expect(hermieState({ activeStepId: 'ask', allDone: true })).toBe('thinking');
	});
});

describe('every input', () => {
	it('returns one of the seven states', () => {
		for (const context of everyContext()) {
			expect(HERMIE_STATES).toContain(hermieState(context));
		}
	});

	it('is pure — the same input twice is the same state twice', () => {
		for (const context of everyContext()) {
			expect(hermieState(context)).toBe(hermieState({ ...context }));
		}
	});

	/// The precedence chain, restated as implications and checked against all
	/// 128 inputs. Each line is one rung of the ladder in the module header.
	it('obeys the precedence chain everywhere', () => {
		for (const context of everyContext()) {
			const state: HermieState = hermieState(context);
			const label = JSON.stringify(context);

			if (context.celebrating) {
				expect(state, label).toBe('celebrating');
			} else if (context.saveFailed) {
				expect(state, label).toBe('sad');
			} else if (context.justCompleted) {
				expect(state, label).toBe('happy');
			} else if (context.blocked) {
				expect(state, label).toBe('sad');
			} else if (context.activeStepId === 'sync_learn') {
				expect(state, label).toBe('learning');
			} else if (context.activeStepId) {
				expect(state, label).toBe('thinking');
			} else if (context.allDone) {
				expect(state, label).toBe('happy');
			} else {
				expect(state, label).toBe('idle');
			}
		}
	});
});

describe('hermieStateForCard', () => {
	const base = {
		progress: progressOf(snapshot()),
		activeStepId: null,
		blockedMessage: null,
		celebrating: false,
		saveFailed: null,
		justCompleted: false
	};

	it('breathes on a fresh card', () => {
		expect(hermieStateForCard(base)).toBe('idle');
	});

	it('reads `allDone` off the progress it is given', () => {
		const allDone = progressOf(
			snapshot({
				firstCaptureCompleted: true,
				firstKBCompileCompleted: true,
				firstQueryCompleted: true
			})
		);
		expect(hermieStateForCard({ ...base, progress: allDone })).toBe('happy');
	});

	it('turns the two message props into flags', () => {
		expect(hermieStateForCard({ ...base, saveFailed: 'the network' })).toBe('sad');
		expect(hermieStateForCard({ ...base, blockedMessage: 'nothing pending' })).toBe('sad');
	});

	/// The card renders both messages behind `{#if}`. An empty string puts no
	/// words on screen, so it must not put a slump on the mascot either.
	it('ignores a message with no words in it', () => {
		expect(hermieStateForCard({ ...base, saveFailed: '', blockedMessage: '' })).toBe('idle');
	});

	it('carries the open step through', () => {
		expect(hermieStateForCard({ ...base, activeStepId: 'save_memory' })).toBe('thinking');
		expect(hermieStateForCard({ ...base, activeStepId: 'sync_learn' })).toBe('learning');
	});

	it('keeps the precedence of the table it delegates to', () => {
		expect(
			hermieStateForCard({
				...base,
				activeStepId: 'ask',
				justCompleted: true,
				saveFailed: 'the network'
			})
		).toBe('sad');
	});
});
