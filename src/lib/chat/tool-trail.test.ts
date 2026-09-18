import { describe, expect, it } from 'vitest';
import { isTerminal, messageDelta, toTrailItem, type HermesRunEvent } from './tool-trail';

const AT = '2026-09-17T12:00:00Z';

function event(name: string, payload: unknown = {}, seq = 1): HermesRunEvent {
	return { runID: 'run-1', seq, event: name, payload, at: AT };
}

describe('toTrailItem', () => {
	it('folds message deltas away instead of making a row per token', () => {
		// Deltas arrive one token at a time. A row each would mean hundreds of
		// one-character entries, which is why the follower buffers them.
		expect(toTrailItem(event('message.delta', { delta: 'he' }))).toBeNull();
		expect(toTrailItem(event('assistant.delta', { delta: 'llo' }))).toBeNull();
		expect(toTrailItem(event('message.started'))).toBeNull();
	});

	it('names the tool that is running', () => {
		const item = toTrailItem(event('tool.started', { tool: 'bash', preview: 'ls -la' }));
		expect(item).toMatchObject({ kind: 'tool', title: 'Running bash', detail: 'ls -la' });
	});

	it('reads the tool name under either wire spelling', () => {
		// decodeHvJson camel-cases keys recursively, including inside this
		// opaque payload, so `tool_name` reaches us as `toolName`. iOS sees the
		// snake_case original. Both must work or the two platforms disagree.
		expect(toTrailItem(event('tool.started', { tool_name: 'grep' }))?.title).toBe('Running grep');
		expect(toTrailItem(event('tool.started', { toolName: 'grep' }))?.title).toBe('Running grep');
	});

	it('falls back to a generic title when the tool is unnamed', () => {
		expect(toTrailItem(event('tool.started', {}))?.title).toBe('Running a tool');
		expect(toTrailItem(event('tool.completed', {}))?.title).toBe('Tool finished');
	});

	it('marks a completed-with-error tool as a failure, not a success', () => {
		const item = toTrailItem(event('tool.completed', { tool: 'bash', error: true }));
		expect(item).toMatchObject({ kind: 'failure', title: 'bash failed' });
	});

	it('shows duration to one decimal place', () => {
		const item = toTrailItem(event('tool.completed', { tool: 'bash', duration: 2.345 }));
		expect(item?.detail).toBe('2.3s');
	});

	it('omits duration when the payload has none rather than inventing 0s', () => {
		expect(toTrailItem(event('tool.completed', { tool: 'bash' }))?.detail).toBeNull();
	});

	it('drops progress events that carry no text', () => {
		// Progress with nothing to say is noise, not a step.
		expect(toTrailItem(event('tool.progress', { tool: 'bash' }))).toBeNull();
		expect(toTrailItem(event('tool.progress', { tool: 'bash', text: '' }))).toBeNull();
		expect(toTrailItem(event('tool.progress', { tool: 'bash', text: 'working' }))).not.toBeNull();
	});

	it('surfaces an approval request as its own kind so the UI can prompt', () => {
		const item = toTrailItem(event('approval.request', { command: 'rm -rf build' }));
		expect(item).toMatchObject({ kind: 'approval', detail: 'rm -rf build' });
	});

	it('records the answer to an approval', () => {
		expect(toTrailItem(event('approval.responded', { choice: 'allow' }))?.title).toBe(
			'You answered allow'
		);
		expect(toTrailItem(event('approval.responded', {}))?.title).toBe('Approval answered');
	});

	it.each([
		['run.started', 'lifecycle'],
		['run.completed', 'success'],
		['run.failed', 'failure'],
		['run.cancelled', 'lifecycle'],
		['error', 'failure']
	])('maps %s to the %s kind', (name, kind) => {
		expect(toTrailItem(event(name))?.kind).toBe(kind);
	});

	it('shows an unknown event by name rather than dropping it', () => {
		// A new upstream event silently vanishing would read as a gap in the
		// run, which is worse than an unpolished label.
		const item = toTrailItem(event('hermes.something.new'));
		expect(item).toMatchObject({ kind: 'lifecycle', title: 'hermes.something.new' });
	});

	it('uses the event seq as the row id so reconnects do not duplicate rows', () => {
		expect(toTrailItem(event('run.started', {}, 42))?.id).toBe(42);
	});

	it('survives a payload that is not an object', () => {
		// `payload` is typed `unknown` and comes straight off the wire.
		for (const payload of [null, undefined, 'a string', 7, []]) {
			expect(() => toTrailItem(event('tool.started', payload))).not.toThrow();
		}
		expect(toTrailItem(event('tool.started', null))?.title).toBe('Running a tool');
	});
});

describe('messageDelta', () => {
	it('extracts the text from both delta spellings', () => {
		expect(messageDelta(event('message.delta', { delta: 'hi' }))).toBe('hi');
		expect(messageDelta(event('assistant.delta', { delta: 'hi' }))).toBe('hi');
	});

	it('returns null for anything that is not a delta', () => {
		expect(messageDelta(event('tool.started', { delta: 'hi' }))).toBeNull();
		expect(messageDelta(event('message.delta', {}))).toBeNull();
	});
});

describe('isTerminal', () => {
	it('recognises the three terminal run events', () => {
		expect(isTerminal(event('run.completed'))).toBe(true);
		expect(isTerminal(event('run.failed'))).toBe(true);
		expect(isTerminal(event('run.cancelled'))).toBe(true);
	});

	it('treats a synthesised watcher event as terminal', () => {
		// The server synthesises `watcher.*` when Hermes never sent a terminal
		// state. Not honouring it would leave the follower streaming forever.
		expect(isTerminal(event('watcher.timeout'))).toBe(true);
	});

	it('does not end the run on ordinary progress', () => {
		expect(isTerminal(event('tool.completed'))).toBe(false);
		expect(isTerminal(event('message.delta'))).toBe(false);
	});
});
