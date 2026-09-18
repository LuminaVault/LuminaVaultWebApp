/**
 * What Hermie is doing, as a pure function of what the card already knows.
 *
 * ## Why this file exists
 *
 * iOS has seven mascot states — `HermieMascotState`: idle, thinking, happy,
 * sad, sleeping, learning, celebrating — and the guided-start wizard drives
 * them. Web had one unconditional idle bob. The names here are the iOS names,
 * spelled the same way on purpose: the two platforms are meant to read as the
 * same character, so "what is Hermie doing right now" has to be one
 * vocabulary, not two.
 *
 * The mapping lives here rather than inline in a component for the same reason
 * `guided-start-reducer.ts` does: it is a truth table with real precedence
 * questions in it, and a truth table belongs somewhere it can be enumerated in
 * a test without a browser. Nothing in this file renders, fetches or ticks.
 *
 * ## Precedence, highest first
 *
 * The interesting cases are the overlaps, and each one is decided here once:
 *
 *  1. **celebrating** — the end of the wizard outranks everything. It is
 *     time-boxed (`CELEBRATION_MS`) and it is the payoff; nothing may sit on
 *     top of it. In particular the third latch flipping sets *both*
 *     `celebrating` and a fresh completion, and the big reaction must win.
 *  2. **sad**, from a failed save. The card is showing `role="alert"` text at
 *     the same moment; a mascot bouncing next to an error contradicts it. This
 *     outranks the completion reward deliberately — the failure persists until
 *     it is cleared, the reward would have lasted two seconds.
 *  3. **happy**, from a completion that just landed. This must outrank
 *     `thinking`, because a step completes *while* its spotlight is open —
 *     that is the normal path, not an edge case — and a reward that lost to
 *     the step it rewards would never be seen at all. It can also fire for
 *     step A while step B is open, when a latch flips on another device.
 *  4. **sad**, from step 2's refusal. A smaller "no" than a failed save, hence
 *     below it; both land on the same state, so the order only documents
 *     intent.
 *  5. **learning / thinking**, from an open step. See `learning` below.
 *  6. **happy**, resting, for a finished card. Settings can bring a completed
 *     card back for the session, with `celebrating` long since false.
 *  7. **idle** — the breathing default.
 *
 * ## `learning` vs `thinking`
 *
 * The iOS README's wizard notes say "thinking while a step is open". This maps
 * step 2 (`sync_learn`) to `learning` instead, because that step is literally
 * handing Hermie something to read and `learning` is literally the absorb
 * pulse. It is the same input on both platforms (`activeStepId`), so iOS can
 * adopt the same line; until it does, this is the one place the two readings
 * differ, and it is flagged here rather than hidden.
 *
 * ## `sleeping`
 *
 * Not reachable from the guided-start card, and not reachable from the wizard
 * on iOS either — it is the dormant-Hermie pose for a surface neither platform
 * has yet. It is in the vocabulary and has a CSS reaction so the set stays
 * whole; it just has no trigger here. Do not invent one out of the wizard's
 * props: an idle first-time user should be invited, not asleep.
 */

import type { GuidedStepId } from './guided-start-steps';
import type { GuidedStartProgress } from './guided-start-reducer';

/** The seven states, in the iOS `HermieMascotState` order. */
export const HERMIE_STATES = [
	'idle',
	'thinking',
	'happy',
	'sad',
	'sleeping',
	'learning',
	'celebrating'
] as const;

export type HermieState = (typeof HERMIE_STATES)[number];

/**
 * How long `happy` is held after a step completes.
 *
 * One cycle of the `happy` reaction (anticipation, takeoff, rise, landing),
 * so the state ends on the same rest pose the animation does instead of being
 * cut off mid-hop. The card owns the timer; this is only the number.
 */
export const HERMIE_HAPPY_MS = 2_000;

/**
 * Everything that can move Hermie. All optional: a caller that cannot know a
 * thing leaves it out rather than asserting `false` about it, which is what
 * lets the spotlight layer ask with one field.
 */
export interface HermieContext {
	/** The step whose spotlight is open. At most one, ever. */
	activeStepId?: GuidedStepId | null;
	/** The end-of-wizard celebration is running. */
	celebrating?: boolean;
	/** A dismiss or reopen could not be saved. */
	saveFailed?: boolean;
	/** Step 2 refused because nothing is pending. */
	blocked?: boolean;
	/** A latch flipped inside the last `HERMIE_HAPPY_MS`. */
	justCompleted?: boolean;
	/** All three steps are done and the card is still on screen. */
	allDone?: boolean;
}

export function hermieState(context: HermieContext = {}): HermieState {
	if (context.celebrating) return 'celebrating';
	if (context.saveFailed) return 'sad';
	if (context.justCompleted) return 'happy';
	if (context.blocked) return 'sad';
	if (context.activeStepId === 'sync_learn') return 'learning';
	if (context.activeStepId) return 'thinking';
	if (context.allDone) return 'happy';
	return 'idle';
}

/**
 * The same table, in the shapes `GuidedStartCard` actually receives.
 *
 * The card holds two `string | null` props whose emptiness is the signal;
 * doing that conversion here keeps the component free of the question and
 * lets the test assert against the real prop types rather than a tidied-up
 * version of them.
 *
 * Truthiness, not `!== null`: the card renders both messages behind `{#if}`,
 * so an empty string shows no text. Hermie must not be the only thing on the
 * card reacting to a message nobody can read.
 */
export function hermieStateForCard(input: {
	progress: GuidedStartProgress;
	activeStepId: GuidedStepId | null;
	blockedMessage: string | null;
	celebrating: boolean;
	saveFailed: string | null;
	justCompleted: boolean;
}): HermieState {
	return hermieState({
		activeStepId: input.activeStepId,
		celebrating: input.celebrating,
		saveFailed: Boolean(input.saveFailed),
		blocked: Boolean(input.blockedMessage),
		justCompleted: input.justCompleted,
		allDone: input.progress.allDone
	});
}
