import { describe, expect, it } from 'vitest';
import {
	MUSE_COPY,
	MUSE_TOOL_LABEL_MAX,
	museMascotState,
	museState,
	toolLabel,
	type MuseState
} from './muse-state';
import type { HermesRunEvent } from './tool-trail';
import type { ChatPhase } from './types';

const AT = '2026-09-23T12:00:00Z';

function event(name: string, payload: unknown = {}, seq = 1): HermesRunEvent {
	return { runID: 'run-1', seq, event: name, payload, at: AT };
}

describe('museState — idle and listening', () => {
	it('is Ready with nothing going on', () => {
		expect(museState({ phase: 'idle' })).toEqual({ state: 'idle', status: 'Ready' });
	});

	it('listens while the composer has focus', () => {
		expect(museState({ phase: 'idle', composerFocused: true })).toEqual({
			state: 'listening',
			status: 'is listening'
		});
	});

	it('ignores a leftover run event once the turn is idle and it succeeded', () => {
		expect(museState({ phase: 'idle', lastTrailEvent: event('run.completed') })).toEqual({
			state: 'idle',
			status: 'Ready'
		});
		expect(museState({ phase: 'idle', lastTrailEvent: event('run.cancelled') }).state).toBe('idle');
	});
});

describe('museState — a direct stream', () => {
	it('thinks before the first token', () => {
		for (const phase of ['starting', 'streaming'] as const) {
			expect(museState({ phase })).toEqual({ state: 'working', status: 'is thinking' });
		}
	});

	it('writes once tokens arrive', () => {
		expect(museState({ phase: 'streaming', hasAnswerText: true })).toEqual({
			state: 'working',
			status: 'is writing'
		});
	});

	it('outranks a focused composer', () => {
		expect(museState({ phase: 'streaming', composerFocused: true }).state).toBe('working');
	});

	it('does not read a run event on a turn that never escalated', () => {
		// The follower from an earlier turn is dropped on send, but the rule
		// must not depend on that: only a delegated turn reads the run feed.
		expect(
			museState({ phase: 'streaming', lastTrailEvent: event('tool.started', { tool: 'terminal' }) })
				.status
		).toBe('is thinking');
	});
});

describe('museState — a delegated run', () => {
	const delegated = (last: HermesRunEvent | null, extra: object = {}) =>
		museState({ phase: 'delegated', lastTrailEvent: last, ...extra });

	it('says the user can leave before the run has said anything', () => {
		expect(delegated(null)).toEqual({
			state: 'working',
			status: 'is still working — you can leave'
		});
		expect(delegated(event('run.started')).status).toBe(MUSE_COPY.stillWorking);
	});

	it('names a known tool as a verb phrase', () => {
		expect(delegated(event('tool.started', { tool: 'web_search' })).status).toBe(
			'is searching the web'
		);
		expect(delegated(event('tool.started', { tool: 'terminal', command: 'ls' })).status).toBe(
			'is running a command'
		);
	});

	it('reads the camel-cased spelling decodeHvJson produces', () => {
		expect(delegated(event('tool.started', { toolName: 'read_file' })).status).toBe(
			'is reading a file'
		);
	});

	it('keeps the label through progress frames', () => {
		expect(
			delegated(event('hermes.tool.progress', { tool: 'web_search', text: 'page 2' })).status
		).toBe('is searching the web');
		expect(delegated(event('tool.progress', { tool: 'patch' })).status).toBe('is editing a file');
	});

	it('falls back to still-working when progress names no tool', () => {
		expect(delegated(event('tool.progress', { text: 'hmm' })).status).toBe(MUSE_COPY.stillWorking);
		expect(delegated(event('tool.started', {})).status).toBe(MUSE_COPY.stillWorking);
	});

	it('goes back to still-working between steps', () => {
		expect(delegated(event('tool.completed', { tool: 'web_search' })).status).toBe(
			MUSE_COPY.stillWorking
		);
		expect(delegated(event('tool.failed', { tool: 'web_search' })).status).toBe(
			MUSE_COPY.stillWorking
		);
		expect(delegated(event('approval.responded', { choice: 'once' })).status).toBe(
			MUSE_COPY.stillWorking
		);
		expect(delegated(event('something.new')).status).toBe(MUSE_COPY.stillWorking);
	});

	it('writes while the answer streams, and thinks while it reasons', () => {
		expect(delegated(event('message.delta', { delta: 'hi' })).status).toBe('is writing');
		expect(delegated(event('assistant.delta', { delta: 'hi' })).status).toBe('is writing');
		expect(delegated(event('reasoning.available', { text: '…' })).status).toBe('is thinking');
		expect(delegated(event('message.started')).status).toBe('is thinking');
	});

	it('asks for approval when the run is blocked on the user', () => {
		expect(delegated(event('approval.request', { command: 'rm -rf x' })).status).toBe(
			'is waiting for your approval'
		);
	});

	it('is working, never listening, even with the composer focused', () => {
		expect(delegated(null, { composerFocused: true }).state).toBe('working');
	});
});

describe('museState — failure', () => {
	it('hits a snag on a failed phase', () => {
		expect(museState({ phase: { failed: 'boom' } })).toEqual({
			state: 'failed',
			status: 'hit a snag'
		});
	});

	it('outranks focus, celebration and leftover text', () => {
		expect(
			museState({
				phase: { failed: 'boom' },
				composerFocused: true,
				celebrating: true,
				hasAnswerText: true
			}).state
		).toBe('failed');
	});

	it('hits a snag when the run failed even though the phase settled to idle', () => {
		// commitRunAnswer settles a finished run to `idle` whatever its ending,
		// so the run event is the only place a failed run is still visible.
		expect(museState({ phase: 'idle', lastTrailEvent: event('run.failed') }).state).toBe('failed');
	});

	it('treats a run LuminaVault lost or timed out as a failure', () => {
		expect(museState({ phase: 'idle', lastTrailEvent: event('watcher.lost') }).status).toBe(
			'hit a snag'
		);
		expect(museState({ phase: 'idle', lastTrailEvent: event('watcher.timeout') }).status).toBe(
			'hit a snag'
		);
	});
});

describe('museState — celebrating', () => {
	it('celebrates a finished turn', () => {
		expect(museState({ phase: 'idle', celebrating: true })).toEqual({
			state: 'celebrating',
			status: 'Ready'
		});
	});

	it('outranks a focused composer', () => {
		expect(museState({ phase: 'idle', celebrating: true, composerFocused: true }).state).toBe(
			'celebrating'
		);
	});

	it('gives way to a new turn', () => {
		expect(museState({ phase: 'starting', celebrating: true }).state).toBe('working');
	});
});

describe('museState — every phase lands on a contract state', () => {
	const phases: ChatPhase[] = ['idle', 'starting', 'streaming', 'delegated', { failed: 'x' }];
	const allowed: MuseState[] = ['idle', 'listening', 'working', 'celebrating', 'failed'];

	it.each(phases.map((phase) => [JSON.stringify(phase), phase] as const))('%s', (_, phase) => {
		for (const composerFocused of [false, true]) {
			for (const celebrating of [false, true]) {
				const view = museState({ phase, composerFocused, celebrating });
				expect(allowed).toContain(view.state);
				expect(view.status.length).toBeGreaterThan(0);
			}
		}
	});
});

describe('toolLabel', () => {
	it('humanises a tool it does not know', () => {
		expect(toolLabel('gmail_search')).toBe('using gmail search');
		expect(toolLabel('mcp_linear_listIssues')).toBe('using linear list issues');
	});

	it('never exceeds the contract cap', () => {
		const label = toolLabel('a_really_long_tool_name_that_goes_on_and_on');
		expect(label.length).toBeLessThanOrEqual(MUSE_TOOL_LABEL_MAX);
		expect(label.endsWith('…')).toBe(true);
	});

	it('keeps every known phrase within the cap', () => {
		for (const tool of ['terminal', 'web_search', 'session_search', 'vision_analyze', 'clarify']) {
			expect(toolLabel(tool).length).toBeLessThanOrEqual(MUSE_TOOL_LABEL_MAX);
		}
	});

	it('still reads as a phrase for a name with nothing in it', () => {
		expect(toolLabel('__')).toBe('using a tool');
	});
});

describe('museMascotState', () => {
	it('uses the idle art for everything but the celebration', () => {
		expect(museMascotState('celebrating')).toBe('celebrating');
		for (const state of ['idle', 'listening', 'working', 'failed'] as const) {
			expect(museMascotState(state)).toBe('idle');
		}
	});
});
