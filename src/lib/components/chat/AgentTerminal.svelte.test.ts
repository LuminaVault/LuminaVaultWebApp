import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import AgentTerminal from './AgentTerminal.svelte';
import type { TerminalEntry } from '#lib/chat/terminal-transcript.js';

const command = (over: Partial<TerminalEntry> = {}): TerminalEntry =>
	({
		kind: 'command',
		id: 1,
		command: 'npm test',
		background: false,
		output: 'ok 12 tests',
		exitCode: 0,
		outputTruncated: false,
		failed: false,
		...over
	}) as TerminalEntry;

describe('AgentTerminal', () => {
	// An older Hermes streams no terminal output; there must be no empty box.
	it('renders nothing without entries', () => {
		const screen = render(AgentTerminal, { entries: [], running: false });
		expect(screen.container.querySelector('section')).toBeNull();
	});

	it('shows the command and its output', async () => {
		const screen = render(AgentTerminal, { entries: [command()], running: false });
		await expect.element(screen.getByText('npm test')).toBeInTheDocument();
		await expect.element(screen.getByText('ok 12 tests')).toBeInTheDocument();
	});

	it('says when a command failed, with its exit code', async () => {
		const screen = render(AgentTerminal, {
			entries: [command({ output: 'boom', exitCode: 2, failed: true } as Partial<TerminalEntry>)],
			running: false
		});
		await expect.element(screen.getByText('exit 2')).toBeInTheDocument();
	});

	it('shows a running command as pending, not as empty output', async () => {
		const screen = render(AgentTerminal, {
			entries: [command({ output: null, exitCode: null } as Partial<TerminalEntry>)],
			running: true
		});
		await expect.element(screen.getByText('…')).toBeInTheDocument();
	});

	it('labels background process output and its budget marker', async () => {
		const screen = render(AgentTerminal, {
			entries: [
				{ kind: 'process', id: 2, processId: 'proc_9', output: 'listening', truncated: true }
			],
			running: true
		});
		await expect.element(screen.getByText(/background · proc_9/)).toBeInTheDocument();
		await expect.element(screen.getByText(/stopped at the run's limit/)).toBeInTheDocument();
	});

	// Read-only by construction.
	it('offers no input of any kind', () => {
		const screen = render(AgentTerminal, { entries: [command()], running: false });
		expect(screen.container.querySelector('input, textarea, [contenteditable]')).toBeNull();
	});

	it('collapses when the reader asks', async () => {
		const screen = render(AgentTerminal, { entries: [command()], running: false });
		await screen.getByRole('button', { name: /Terminal/ }).click();
		await expect.element(screen.getByText('ok 12 tests')).not.toBeInTheDocument();
	});
});
