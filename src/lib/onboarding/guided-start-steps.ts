/**
 * The three steps of "Get started with Hermie", and the copy that goes with
 * them.
 *
 * This file is a transcription of `docs/guided-start.md`, which is the
 * cross-platform contract. iOS, web and later Android all ship these exact
 * ids and these exact strings — the id is the PostHog `step` property
 * verbatim, so a funnel reads the same on every platform without a mapping
 * table in the middle. Changing a string here is a contract change: update the
 * doc and the other platforms in the same breath, and
 * `src/lib/parity/guided-start-steps.test.ts` will tell you if you did not.
 *
 * `target` is a second, separate axis, deliberately not the id. A step is a
 * task (`sync_learn`); a target is the place on screen that teaches it
 * (`sync`). They happen to be 1:1 today, but a step that moved to a different
 * control, or two steps taught at the same one, would break a scheme that
 * conflated them.
 *
 * Nothing in here fetches or renders. It is the vocabulary the reducer, the
 * store, the card and the spotlight layer all speak.
 */

/** Step ids. Also the analytics `step` property, verbatim. */
export type GuidedStepId = 'save_memory' | 'sync_learn' | 'ask';

/** `data-guide` attribute values on the three real controls being taught. */
export type GuideTarget = 'composer' | 'sync' | 'chat';

export interface GuidedStartStep {
	readonly id: GuidedStepId;
	/** The card row's label. */
	readonly title: string;
	/** What Hermie says in the spotlight bubble. */
	readonly hermieLine: string;
	/** Which `[data-guide="…"]` element the spotlight looks for. */
	readonly target: GuideTarget;
}

export const GUIDED_START_STEPS: readonly GuidedStartStep[] = [
	{
		id: 'save_memory',
		title: 'Save a memory',
		hermieLine: 'Type anything you want to remember, then Save.',
		target: 'composer'
	},
	{
		id: 'sync_learn',
		title: 'Sync & Learn',
		hermieLine: 'Now let me read it — tap Sync & Learn.',
		target: 'sync'
	},
	{
		id: 'ask',
		title: 'Ask about it',
		hermieLine: 'Ask me anything about what you just saved.',
		target: 'chat'
	}
] as const;

/** Card headline. */
export const GUIDED_START_HEADLINE = 'Get started with Hermie';

/** Shown with Hermie celebrating, once all three are done. */
export const GUIDED_START_COMPLETION_LINE = "That's the whole loop. Everything you save, I learn.";

/** The one button in the spotlight bubble. */
export const GUIDED_START_SKIP_LABEL = 'Skip';

/**
 * Step 2's refusal. An empty compile returns early server-side and latches
 * nothing, so starting the step with nothing pending would spotlight a button
 * that cannot possibly finish the step.
 */
export const GUIDED_START_NOTHING_PENDING_LINE =
	"Save something first — then I'll have something to learn.";

export const GUIDED_START_STEP_IDS: readonly GuidedStepId[] = GUIDED_START_STEPS.map(
	(step) => step.id
);

export const GUIDED_START_TOTAL_STEPS = GUIDED_START_STEPS.length;

export function guidedStartStep(id: GuidedStepId): GuidedStartStep {
	const step = GUIDED_START_STEPS.find((candidate) => candidate.id === id);
	// Unreachable through the literal union, but a thrown error beats a silent
	// `undefined` reaching the bubble if someone widens the type later.
	if (!step) throw new Error(`unknown guided step ${id}`);
	return step;
}

export function isGuidedStepId(value: string): value is GuidedStepId {
	return (GUIDED_START_STEP_IDS as readonly string[]).includes(value);
}

/** Zero-based position, for the `n of 3` row index. */
export function guidedStepIndex(id: GuidedStepId): number {
	return GUIDED_START_STEP_IDS.indexOf(id);
}
