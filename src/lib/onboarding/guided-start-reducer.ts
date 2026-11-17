/**
 * The guided-start phase machine, as a pure function.
 *
 * No runes, no fetch, no timers, no imports from `$app` or `$env`. Everything
 * that talks to the world lives in `guided-start.svelte.ts`; this file only
 * answers "given what we knew and what just happened, what do we know now, and
 * what should be reported". That split is what makes the doc's truth table
 * testable without a browser, a clock or a server.
 *
 * Two rules from `docs/guided-start.md` shape the whole thing:
 *
 *  - **Completion is the server's word.** The only way a step finishes is a
 *    `snapshot` event whose latch flipped. There is no client-side "done".
 *  - **At most one step is ever active.**
 *
 * Analytics are returned as `effects` rather than fired here, so the same
 * reduction can be asserted in a test without a telemetry double.
 */

import {
	GUIDED_START_NOTHING_PENDING_LINE,
	GUIDED_START_STEPS,
	GUIDED_START_TOTAL_STEPS,
	type GuidedStepId
} from './guided-start-steps';

/** The three latches the wizard reads. Never written by a client. */
export interface GuidedStartSnapshot {
	firstCaptureCompleted: boolean;
	firstKBCompileCompleted: boolean;
	firstQueryCompleted: boolean;
}

export type GuidedStartSource = 'auto' | 'settings';

export interface ActiveGuidedStep {
	stepId: GuidedStepId;
	/** Wall clock at `start`, for `elapsed_ms`. */
	startedAt: number;
	source: GuidedStartSource;
	/**
	 * Whether this tab saw the user actually do the thing. When a latch flips
	 * without it, the deed happened on another device — which is all
	 * `completed_elsewhere` claims.
	 */
	localActionSeen: boolean;
}

export interface GuidedStartState {
	/** `null` until the first `GET /v1/onboarding` lands. */
	snapshot: GuidedStartSnapshot | null;
	dismissed: boolean;
	active: ActiveGuidedStep | null;
	/** Step 2's refusal, shown on the card instead of opening a spotlight. */
	blocked: { stepId: GuidedStepId; message: string } | null;
	celebrating: boolean;
	/**
	 * A dismissal that arrived from another device while a step was open. The
	 * doc defers it rather than yanking the overlay out from under the user.
	 */
	deferredDismissed: boolean;
	/** `guided_start_completed` is a once-per-account event, not a once-per-poll one. */
	announcedCompleted: boolean;
}

export type GuidedStartEvent =
	| {
			type: 'start';
			stepId: GuidedStepId;
			/** The refresh the doc requires before a step opens. */
			snapshot: GuidedStartSnapshot;
			source: GuidedStartSource;
			at: number;
			/**
			 * Unprocessed vault rows, for step 2's guard. `null` means the count
			 * could not be read, which is not the same as zero.
			 */
			pending?: number | null;
	  }
	| { type: 'skip'; at: number }
	| {
			type: 'snapshot';
			snapshot: GuidedStartSnapshot;
			dismissed?: boolean;
			at: number;
			localActionSeen?: boolean;
	  }
	| { type: 'timeout'; at: number }
	| { type: 'celebrated' };

export type GuidedStartEffect =
	| { kind: 'step_started'; step: GuidedStepId; source: GuidedStartSource }
	| {
			kind: 'step_completed';
			step: GuidedStepId;
			elapsedMs: number;
			completedElsewhere: boolean;
	  }
	| { kind: 'step_skipped'; step: GuidedStepId; elapsedMs: number }
	| { kind: 'step_timed_out'; step: GuidedStepId; elapsedMs: number }
	| { kind: 'completed' };

export interface GuidedStartResult {
	state: GuidedStartState;
	effects: GuidedStartEffect[];
}

export interface GuidedStartVisibility {
	loaded: boolean;
	allDone: boolean;
	dismissed: boolean;
	visible: boolean;
}

export interface GuidedStartProgress {
	completed: number;
	total: number;
	allDone: boolean;
	done: Record<GuidedStepId, boolean>;
	/** The step a fresh "Start" should open, or `null` when there is none left. */
	nextIncomplete: GuidedStepId | null;
}

export function emptyGuidedStartState(): GuidedStartState {
	return {
		snapshot: null,
		dismissed: false,
		active: null,
		blocked: null,
		celebrating: false,
		deferredDismissed: false,
		announcedCompleted: false
	};
}

/**
 * `visible := loaded && !allDone && !dismissed`.
 *
 * A missing snapshot renders nothing at all rather than an optimistic card:
 * the fresh-account case and the finished-account case look identical until
 * the first read lands, and a card that appears for 200ms and vanishes is
 * worse than one that appears 200ms late.
 */
export function visibility(
	snapshot: GuidedStartSnapshot | null,
	dismissed: boolean
): GuidedStartVisibility {
	const loaded = snapshot !== null;
	const allDone = loaded && progressOf(snapshot).allDone;
	return {
		loaded,
		allDone,
		dismissed,
		visible: loaded && !allDone && !dismissed
	};
}

const LATCH_OF: Record<GuidedStepId, keyof GuidedStartSnapshot> = {
	save_memory: 'firstCaptureCompleted',
	sync_learn: 'firstKBCompileCompleted',
	ask: 'firstQueryCompleted'
};

export function isStepComplete(
	snapshot: GuidedStartSnapshot | null,
	stepId: GuidedStepId
): boolean {
	// oxlint-disable-next-line typescript/no-unnecessary-boolean-literal-compare -- the snapshot is a server payload: a latch that is absent must read as not done
	return snapshot ? snapshot[LATCH_OF[stepId]] === true : false;
}

export function progressOf(snapshot: GuidedStartSnapshot | null): GuidedStartProgress {
	const done = {
		save_memory: isStepComplete(snapshot, 'save_memory'),
		sync_learn: isStepComplete(snapshot, 'sync_learn'),
		ask: isStepComplete(snapshot, 'ask')
	};
	const completed = GUIDED_START_STEPS.filter((step) => done[step.id]).length;
	return {
		completed,
		total: GUIDED_START_TOTAL_STEPS,
		allDone: completed === GUIDED_START_TOTAL_STEPS,
		done,
		nextIncomplete: GUIDED_START_STEPS.find((step) => !done[step.id])?.id ?? null
	};
}

export function reduce(state: GuidedStartState, event: GuidedStartEvent): GuidedStartResult {
	switch (event.type) {
		case 'start':
			return start(state, event);
		case 'snapshot':
			return applySnapshot(state, event);
		case 'skip':
			return closeActive(state, event.at, 'step_skipped');
		case 'timeout':
			return closeActive(state, event.at, 'step_timed_out');
		case 'celebrated':
			return celebrated(state);
	}
}

/**
 * The celebration finished — which is where `guided_start_completed` belongs.
 *
 * The doc puts it here rather than on the latch that closed the loop, and says
 * why: the celebration is part of the last step, so an event fired the moment
 * the flag flipped makes the funnel's final stage look instant.
 *
 * `announcedCompleted` keeps it to one. It is also set, without ever
 * celebrating, for an account that walked in already finished — so a stray
 * `celebrated` from a remount cannot conjure the event out of nothing.
 *
 * Waiting for the celebration means a tab that dies inside it never reports
 * the loop closing at all. That hole is deliberate, and argued out at
 * `CELEBRATION_MS` in `guided-start.svelte.ts` — read that before moving this
 * back onto the latch.
 */
function celebrated(state: GuidedStartState): GuidedStartResult {
	if (!state.celebrating) return { state, effects: [] };
	const announced = state.announcedCompleted;
	return {
		state: { ...state, celebrating: false, announcedCompleted: true },
		effects: announced ? [] : [{ kind: 'completed' }]
	};
}

function start(
	state: GuidedStartState,
	event: Extract<GuidedStartEvent, { type: 'start' }>
): GuidedStartResult {
	const effects: GuidedStartEffect[] = [];

	// Leaving one step for another is a skip of the first, not a silent swap.
	let next = state;
	if (state.active) {
		const closed = closeActive(state, event.at, 'step_skipped');
		next = closed.state;
		effects.push(...closed.effects);
	}

	next = { ...next, snapshot: event.snapshot, blocked: null };

	// The doc: starting a step refreshes first, and if that step's latch is
	// already true we skip ahead rather than spotlight finished work.
	const progress = progressOf(event.snapshot);
	const target = isStepComplete(event.snapshot, event.stepId)
		? progress.nextIncomplete
		: event.stepId;
	if (!target) return { state: next, effects };

	// An empty compile latches nothing, so step 2 with nothing pending would be
	// a spotlight on a button that cannot finish the step. `null` is unknown,
	// not zero: a dead count endpoint must not withhold the step.
	if (target === 'sync_learn' && event.pending === 0) {
		return {
			state: {
				...next,
				blocked: { stepId: 'sync_learn', message: GUIDED_START_NOTHING_PENDING_LINE }
			},
			effects
		};
	}

	effects.push({ kind: 'step_started', step: target, source: event.source });
	return {
		state: {
			...next,
			active: {
				stepId: target,
				startedAt: event.at,
				source: event.source,
				localActionSeen: false
			}
		},
		effects
	};
}

function applySnapshot(
	state: GuidedStartState,
	event: Extract<GuidedStartEvent, { type: 'snapshot' }>
): GuidedStartResult {
	const effects: GuidedStartEffect[] = [];
	const wasAllDone = state.snapshot ? progressOf(state.snapshot).allDone : null;
	const nowAllDone = progressOf(event.snapshot).allDone;

	let next: GuidedStartState = { ...state, snapshot: event.snapshot };

	// A dismissal from another device waits for the open step to end; an
	// un-dismissal ("Show me around" on a phone) applies at once, because it
	// only ever reveals.
	if (event.dismissed !== undefined) {
		if (event.dismissed && next.active) {
			next = { ...next, deferredDismissed: true };
		} else {
			next = { ...next, dismissed: event.dismissed, deferredDismissed: false };
		}
	}

	const active = next.active;
	if (active) {
		const completedNow =
			!isStepComplete(state.snapshot, active.stepId) &&
			isStepComplete(event.snapshot, active.stepId);
		if (completedNow) {
			effects.push({
				kind: 'step_completed',
				step: active.stepId,
				elapsedMs: Math.max(0, event.at - active.startedAt),
				// Nothing local corroborated it, so it happened somewhere else.
				completedElsewhere: !(event.localActionSeen ?? active.localActionSeen)
			});
			next = applyDeferredDismissal({ ...next, active: null });
		} else if (event.localActionSeen) {
			next = { ...next, active: { ...active, localActionSeen: true } };
		}
	}

	// The loop being closed now — not an account that walked in already
	// finished, which is what `wasAllDone === null` is. That one is marked
	// announced without ever celebrating, so it can never emit `completed`.
	//
	// The event itself waits for `celebrated`; all that happens here is the
	// celebration starting.
	if (nowAllDone && wasAllDone === false && !next.announcedCompleted) {
		next = { ...next, celebrating: true };
	} else if (nowAllDone && wasAllDone === null) {
		next = { ...next, announcedCompleted: true };
	}

	return { state: next, effects };
}

function closeActive(
	state: GuidedStartState,
	at: number,
	kind: 'step_skipped' | 'step_timed_out'
): GuidedStartResult {
	const active = state.active;
	if (!active) {
		return { state: state.blocked ? { ...state, blocked: null } : state, effects: [] };
	}
	return {
		state: applyDeferredDismissal({ ...state, active: null, blocked: null }),
		effects: [{ kind, step: active.stepId, elapsedMs: Math.max(0, at - active.startedAt) }]
	};
}

function applyDeferredDismissal(state: GuidedStartState): GuidedStartState {
	if (!state.deferredDismissed) return state;
	return { ...state, dismissed: true, deferredDismissed: false };
}
