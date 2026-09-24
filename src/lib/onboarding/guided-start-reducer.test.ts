import { describe, expect, it } from 'vitest';
import {
	GUIDED_START_NOTHING_PENDING_LINE,
	type GuidedStepId
} from '#lib/onboarding/guided-start-steps.js';
import {
	emptyGuidedStartState,
	progressOf,
	reduce,
	visibility,
	type GuidedStartEffect,
	type GuidedStartSnapshot,
	type GuidedStartState
} from '#lib/onboarding/guided-start-reducer.js';

function snap(first = false, compile = false, query = false): GuidedStartSnapshot {
	return {
		firstCaptureCompleted: first,
		firstKBCompileCompleted: compile,
		firstQueryCompleted: query
	};
}

const NONE = snap();
const ALL = snap(true, true, true);

/** State with a snapshot already in hand and no step running. */
function loadedState(snapshot: GuidedStartSnapshot = NONE, dismissed = false): GuidedStartState {
	return reduce(emptyGuidedStartState(), {
		type: 'snapshot',
		snapshot,
		dismissed,
		at: 0
	}).state;
}

/** Start `stepId` against `snapshot`, from a loaded resting card. */
function started(
	stepId: GuidedStepId,
	snapshot: GuidedStartSnapshot = NONE,
	options: { pending?: number | null; at?: number } = {}
) {
	return reduce(loadedState(snapshot), {
		type: 'start',
		stepId,
		snapshot,
		source: 'auto',
		at: options.at ?? 1000,
		pending: options.pending ?? 1
	});
}

function kinds(effects: readonly GuidedStartEffect[]): string[] {
	return effects.map((effect) => effect.kind);
}

describe('visibility', () => {
	it('renders nothing before a snapshot is in hand', () => {
		// No flash of a card that a loaded snapshot may immediately hide.
		expect(visibility(null, false).visible).toBe(false);
		expect(visibility(null, false).loaded).toBe(false);
	});

	it('shows a fresh, undismissed account — that is the auto-show', () => {
		expect(visibility(NONE, false)).toEqual({
			loaded: true,
			allDone: false,
			dismissed: false,
			visible: true
		});
	});

	it('hides once all three latches are true', () => {
		expect(visibility(ALL, false).visible).toBe(false);
		expect(visibility(ALL, false).allDone).toBe(true);
	});

	it('hides when dismissed, even with work outstanding', () => {
		expect(visibility(NONE, true).visible).toBe(false);
	});

	it('stays visible while only some of the loop is done', () => {
		expect(visibility(snap(true), false).visible).toBe(true);
		expect(visibility(snap(true, true), false).visible).toBe(true);
	});

	it('hides a finished and dismissed account', () => {
		expect(visibility(ALL, true).visible).toBe(false);
	});
});

describe('progressOf', () => {
	it('counts nothing before a snapshot arrives', () => {
		expect(progressOf(null)).toEqual({
			completed: 0,
			total: 3,
			allDone: false,
			done: { save_memory: false, sync_learn: false, ask: false },
			nextIncomplete: 'save_memory'
		});
	});

	it('reads n of 3 straight off the latches', () => {
		expect(progressOf(snap(true, false, true)).completed).toBe(2);
		expect(progressOf(snap(true, false, true)).nextIncomplete).toBe('sync_learn');
		expect(progressOf(ALL)).toMatchObject({ completed: 3, allDone: true, nextIncomplete: null });
	});
});

describe('reduce › start', () => {
	it('opens the requested step and says so once', () => {
		const { state, effects } = started('save_memory');

		expect(state.active).toEqual({
			stepId: 'save_memory',
			startedAt: 1000,
			source: 'auto',
			localActionSeen: false
		});
		expect(effects).toEqual([{ kind: 'step_started', step: 'save_memory', source: 'auto' }]);
	});

	it('skips ahead when the requested step is already latched', () => {
		// Refreshing first is the store's job; the reducer is handed the fresh
		// snapshot and must not spotlight something already done.
		const { state, effects } = started('save_memory', snap(true));

		expect(state.active?.stepId).toBe('sync_learn');
		expect(effects).toEqual([{ kind: 'step_started', step: 'sync_learn', source: 'auto' }]);
	});

	it('opens nothing when the refresh says everything is done', () => {
		const { state, effects } = started('save_memory', ALL);

		expect(state.active).toBeNull();
		expect(state.snapshot).toEqual(ALL);
		expect(kinds(effects)).toEqual([]);
	});

	it('refuses step 2 with nothing pending, and says why', () => {
		// An empty compile returns early server-side and latches nothing, so
		// this step could never finish.
		const { state, effects } = started('sync_learn', snap(true), { pending: 0 });

		expect(state.active).toBeNull();
		expect(state.blocked).toEqual({
			stepId: 'sync_learn',
			message: GUIDED_START_NOTHING_PENDING_LINE
		});
		expect(kinds(effects)).toEqual([]);
	});

	it('starts step 2 when the pending count is unknown', () => {
		// A dead count endpoint must not withhold the step; the worst case is a
		// compile that latches nothing and times out quietly.
		const { state } = started('sync_learn', snap(true), { pending: null });

		expect(state.active?.stepId).toBe('sync_learn');
		expect(state.blocked).toBeNull();
	});

	it('clears a previous refusal when a step does start', () => {
		const blocked = started('sync_learn', snap(true), { pending: 0 }).state;

		const { state } = reduce(blocked, {
			type: 'start',
			stepId: 'sync_learn',
			snapshot: snap(true),
			source: 'auto',
			at: 2000,
			pending: 3
		});

		expect(state.blocked).toBeNull();
		expect(state.active?.stepId).toBe('sync_learn');
	});

	it('keeps at most one step active', () => {
		const first = started('save_memory').state;

		const { state, effects } = reduce(first, {
			type: 'start',
			stepId: 'ask',
			snapshot: NONE,
			source: 'auto',
			at: 5000,
			pending: 1
		});

		expect(state.active?.stepId).toBe('ask');
		// The abandoned step is reported, not dropped on the floor.
		expect(effects).toEqual([
			{ kind: 'step_skipped', step: 'save_memory', elapsedMs: 4000 },
			{ kind: 'step_started', step: 'ask', source: 'auto' }
		]);
	});
});

describe('reduce › snapshot', () => {
	it('completes the open step when its latch flips', () => {
		const active = started('save_memory').state;

		const { state, effects } = reduce(active, {
			type: 'snapshot',
			snapshot: snap(true),
			at: 4000,
			localActionSeen: true
		});

		expect(state.active).toBeNull();
		expect(effects).toEqual([
			{
				kind: 'step_completed',
				step: 'save_memory',
				elapsedMs: 3000,
				completedElsewhere: false
			}
		]);
	});

	it('marks a completion the tab never saw as completed elsewhere', () => {
		const active = started('save_memory').state;

		const { effects } = reduce(active, {
			type: 'snapshot',
			snapshot: snap(true),
			at: 2500
		});

		expect(effects).toEqual([
			{
				kind: 'step_completed',
				step: 'save_memory',
				elapsedMs: 1500,
				completedElsewhere: true
			}
		]);
	});

	it('ignores a latch that is not the open step', () => {
		const active = started('save_memory').state;

		const { state, effects } = reduce(active, {
			type: 'snapshot',
			snapshot: snap(false, true),
			at: 3000
		});

		expect(state.active?.stepId).toBe('save_memory');
		expect(kinds(effects)).toEqual([]);
	});

	it('celebrates when the last step lands, without announcing completion yet', () => {
		const active = started('ask', snap(true, true)).state;

		const { state, effects } = reduce(active, {
			type: 'snapshot',
			snapshot: ALL,
			at: 3000,
			localActionSeen: true
		});

		expect(state.celebrating).toBe(true);
		// `completed` belongs to the end of the celebration, not to the latch.
		// The doc is explicit about why: the celebration is part of the step, and
		// firing here makes the funnel's last stage look instant.
		expect(kinds(effects)).toEqual(['step_completed']);

		// A second identical snapshot must not celebrate again, and must not
		// close the celebration that is still running.
		const again = reduce(state, { type: 'snapshot', snapshot: ALL, at: 4000 });
		expect(kinds(again.effects)).toEqual([]);
		expect(again.state.celebrating).toBe(true);
	});

	it('announces completion when the celebration ends, exactly once', () => {
		const active = started('ask', snap(true, true)).state;
		const done = reduce(active, { type: 'snapshot', snapshot: ALL, at: 3000 }).state;

		const first = reduce(done, { type: 'celebrated' });

		expect(first.state.celebrating).toBe(false);
		expect(kinds(first.effects)).toEqual(['completed']);

		// A second `celebrated` — a remount, a second timer — says nothing.
		expect(kinds(reduce(first.state, { type: 'celebrated' }).effects)).toEqual([]);

		// Nor does a later poll re-open the celebration it already closed.
		const later = reduce(first.state, { type: 'snapshot', snapshot: ALL, at: 9000 });
		expect(later.state.celebrating).toBe(false);
		expect(kinds(later.effects)).toEqual([]);
	});

	it('does not celebrate or announce an account that was already finished', () => {
		// Someone who did the loop months ago opens Home; nothing happened now.
		const loaded = reduce(emptyGuidedStartState(), {
			type: 'snapshot',
			snapshot: ALL,
			at: 0
		});

		expect(kinds(loaded.effects)).toEqual([]);
		expect(loaded.state.celebrating).toBe(false);

		// And a stray `celebrated` cannot conjure the event out of nothing.
		expect(kinds(reduce(loaded.state, { type: 'celebrated' }).effects)).toEqual([]);
	});

	it('defers a dismissal from another device until the open step ends', () => {
		const active = started('save_memory').state;

		const arrived = reduce(active, {
			type: 'snapshot',
			snapshot: NONE,
			dismissed: true,
			at: 3000
		}).state;

		expect(arrived.dismissed).toBe(false);
		expect(arrived.active?.stepId).toBe('save_memory');

		const skipped = reduce(arrived, { type: 'skip', at: 4000 }).state;
		expect(skipped.dismissed).toBe(true);
	});

	it('takes a dismissal immediately when no step is open', () => {
		const { state } = reduce(loadedState(), {
			type: 'snapshot',
			snapshot: NONE,
			dismissed: true,
			at: 100
		});

		expect(state.dismissed).toBe(true);
		expect(visibility(state.snapshot, state.dismissed).visible).toBe(false);
	});

	it('clears a dismissal that was lifted elsewhere', () => {
		const dismissed = loadedState(NONE, true);

		const { state } = reduce(dismissed, {
			type: 'snapshot',
			snapshot: NONE,
			dismissed: false,
			at: 100
		});

		expect(state.dismissed).toBe(false);
	});
});

describe('reduce › skip and timeout', () => {
	it('reports a skip with the time the step was open', () => {
		const active = started('sync_learn', snap(true)).state;

		const { state, effects } = reduce(active, { type: 'skip', at: 9000 });

		expect(state.active).toBeNull();
		expect(effects).toEqual([{ kind: 'step_skipped', step: 'sync_learn', elapsedMs: 8000 }]);
	});

	it('closes a timed-out step quietly', () => {
		const active = started('save_memory').state;

		const { state, effects } = reduce(active, { type: 'timeout', at: 301_000 });

		expect(state.active).toBeNull();
		expect(effects).toEqual([{ kind: 'step_timed_out', step: 'save_memory', elapsedMs: 300_000 }]);
	});

	it('ignores a skip or timeout with nothing open', () => {
		const resting = loadedState();

		expect(reduce(resting, { type: 'skip', at: 10 }).effects).toEqual([]);
		expect(reduce(resting, { type: 'timeout', at: 10 }).effects).toEqual([]);
	});

	it('drops the refusal message when the card is skipped away from', () => {
		const blocked = started('sync_learn', snap(true), { pending: 0 }).state;

		expect(reduce(blocked, { type: 'skip', at: 10 }).state.blocked).toBeNull();
	});
});
