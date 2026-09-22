import { describe, expect, it } from 'vitest';
import {
	buildTerminalTranscript,
	MAX_PROCESS_CHARS,
	type TerminalCommand
} from './terminal-transcript';
import type { HermesRunEvent } from './tool-trail';

let seq = 0;
function ev(event: string, payload: Record<string, unknown>): HermesRunEvent {
	seq += 1;
	return { runID: 'run', seq, event, payload, at: new Date(0).toISOString() } as HermesRunEvent;
}

describe('terminal transcript', () => {
	it('pairs a command with its output and exit code', () => {
		const entries = buildTerminalTranscript([
			ev('tool.started', { tool: 'terminal', command: 'ls' }),
			ev('tool.completed', {
				tool: 'terminal',
				output: 'a.txt',
				exitCode: 0,
				outputTruncated: false
			})
		]);
		expect(entries).toHaveLength(1);
		const command = entries[0] as TerminalCommand;
		expect(command).toMatchObject({ command: 'ls', output: 'a.txt', exitCode: 0, failed: false });
	});

	// iOS reads the raw payload; web's decoder camel-cases it. Both spellings.
	it('reads snake_case payload keys too', () => {
		const [entry] = buildTerminalTranscript([
			ev('tool.started', { tool: 'terminal', command: 'false' }),
			ev('tool.completed', { tool: 'terminal', output: '', exit_code: 1, output_truncated: true })
		]) as TerminalCommand[];
		expect(entry).toMatchObject({ exitCode: 1, outputTruncated: true, failed: true });
	});

	it('shows a command as running until it completes', () => {
		const [entry] = buildTerminalTranscript([
			ev('tool.started', { tool: 'terminal', command: 'sleep 5' })
		]) as TerminalCommand[];
		expect(entry.output).toBeNull();
	});

	it('closes commands oldest first', () => {
		const entries = buildTerminalTranscript([
			ev('tool.started', { tool: 'terminal', command: 'one' }),
			ev('tool.completed', { tool: 'terminal', output: 'first' }),
			ev('tool.started', { tool: 'terminal', command: 'two' }),
			ev('tool.completed', { tool: 'terminal', output: 'second' })
		]) as TerminalCommand[];
		expect(entries.map((e) => [e.command, e.output])).toEqual([
			['one', 'first'],
			['two', 'second']
		]);
	});

	it('ignores every other tool', () => {
		expect(
			buildTerminalTranscript([
				ev('tool.started', { tool: 'read_file', preview: 'x' }),
				ev('tool.completed', { tool: 'read_file', output: 'y' })
			])
		).toEqual([]);
	});

	// An older Hermes sends the tool events without `command`. No blanks.
	it('renders nothing from a Hermes that does not stream terminal output', () => {
		expect(
			buildTerminalTranscript([
				ev('tool.started', { tool: 'terminal', preview: 'ls' }),
				ev('tool.completed', { tool: 'terminal', duration: 0.1, error: false })
			])
		).toEqual([]);
	});

	it('marks a failed tool as failed with its error text', () => {
		const [entry] = buildTerminalTranscript([
			ev('tool.started', { tool: 'terminal', command: 'rm -rf /' }),
			ev('tool.failed', { tool: 'terminal', error: 'blocked by policy' })
		]) as TerminalCommand[];
		expect(entry).toMatchObject({ failed: true, output: 'blocked by policy' });
	});

	it('appends background chunks per process', () => {
		const entries = buildTerminalTranscript([
			ev('terminal.output', { processId: 'p1', chunk: 'listening\n' }),
			ev('terminal.output', { process_id: 'p2', chunk: 'other\n' }),
			ev('terminal.output', { processId: 'p1', chunk: 'GET /\n' })
		]);
		expect(entries.map((e) => (e.kind === 'process' ? [e.processId, e.output] : null))).toEqual([
			['p1', 'listening\nGET /\n'],
			['p2', 'other\n']
		]);
	});

	it('carries the budget marker', () => {
		const [entry] = buildTerminalTranscript([
			ev('terminal.output', { processId: 'p1', chunk: 'x' }),
			ev('terminal.output', { processId: 'p1', chunk: '', truncated: true })
		]);
		expect(entry).toMatchObject({ kind: 'process', output: 'x', truncated: true });
	});

	it('keeps only the newest output past the client cap', () => {
		const [entry] = buildTerminalTranscript([
			ev('terminal.output', { processId: 'p1', chunk: 'a'.repeat(MAX_PROCESS_CHARS) }),
			ev('terminal.output', { processId: 'p1', chunk: 'END' })
		]);
		expect(entry.kind === 'process' && entry.output.length).toBe(MAX_PROCESS_CHARS);
		expect(entry.kind === 'process' && entry.output.endsWith('END')).toBe(true);
	});

	it('returns the same array for an event that adds nothing', async () => {
		const { applyTerminalEvent } = await import('./terminal-transcript');
		const before = buildTerminalTranscript([
			ev('tool.started', { tool: 'terminal', command: 'ls' })
		]);
		expect(applyTerminalEvent(before, ev('message.delta', { delta: 'hi' }))).toBe(before);
	});
});
