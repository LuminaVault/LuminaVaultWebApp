/**
 * What the agent ran in its terminal, rebuilt from the run's events.
 *
 * Hermes (LuminaVaultHermesAgent#14) puts the terminal tool's `command` on
 * `tool.started`, its `output`, `exitCode` and `outputTruncated` on
 * `tool.completed`, and streams background-process output as
 * `terminal.output` chunks keyed by `processId`. Nothing new is stored: this
 * is a pure fold over the event rows the run feed already replays, so a
 * reconnect or a reload rebuilds exactly the same transcript.
 *
 * An older Hermes sends none of these fields, and the transcript is empty —
 * the view renders nothing rather than a terminal full of blanks.
 *
 * Keep in step with the iOS `AgentTerminalTranscript`: one contract, two
 * renderers.
 */
import { field, type HermesRunEvent } from './tool-trail';

export interface TerminalCommand {
	kind: 'command';
	/** The `tool.started` seq. Stable across replays, so keyed lists hold. */
	id: number;
	command: string;
	background: boolean;
	/** `null` while the command is still running. */
	output: string | null;
	exitCode: number | null;
	outputTruncated: boolean;
	failed: boolean;
}

export interface TerminalProcess {
	kind: 'process';
	/** The seq of the first chunk seen for this process. */
	id: number;
	processId: string;
	output: string;
	/** Hermes stopped streaming this run's background output at its budget. */
	truncated: boolean;
}

export type TerminalEntry = TerminalCommand | TerminalProcess;

/** Past this the oldest output is dropped from the view. Hermes caps a run
 *  at 256k characters of background output; this is the client's own floor
 *  so a long-lived tab cannot grow without bound. */
export const MAX_PROCESS_CHARS = 256_000;

const TERMINAL_TOOL = 'terminal';

function str(value: unknown): string | null {
	return typeof value === 'string' ? value : null;
}

/**
 * Folds one event into the transcript. Returns the same array when the event
 * contributes nothing, so a caller can skip a reactive write.
 */
export function applyTerminalEvent(
	entries: readonly TerminalEntry[],
	event: HermesRunEvent
): readonly TerminalEntry[] {
	const payload = event.payload;

	if (event.event === 'tool.started') {
		if (str(field(payload, 'tool')) !== TERMINAL_TOOL) return entries;
		const command = str(field(payload, 'command'));
		if (!command) return entries;
		return [
			...entries,
			{
				kind: 'command',
				id: event.seq,
				command,
				background: field(payload, 'background') === true,
				output: null,
				exitCode: null,
				outputTruncated: false,
				failed: false
			}
		];
	}

	if (event.event === 'tool.completed' || event.event === 'tool.failed') {
		if (str(field(payload, 'tool')) !== TERMINAL_TOOL) return entries;
		// Hermes runs tools one at a time per run, so a completion closes the
		// oldest command still open.
		const index = entries.findIndex((entry) => entry.kind === 'command' && entry.output === null);
		const open = entries[index];
		if (open?.kind !== 'command') return entries;
		const exit = field(payload, 'exit_code');
		const closed: TerminalCommand = {
			...open,
			output: str(field(payload, 'output')) ?? str(field(payload, 'error')) ?? '',
			exitCode: typeof exit === 'number' ? exit : null,
			outputTruncated: field(payload, 'output_truncated') === true,
			failed:
				event.event === 'tool.failed' ||
				field(payload, 'error') === true ||
				(typeof exit === 'number' && exit !== 0)
		};
		return entries.map((entry, i) => (i === index ? closed : entry));
	}

	if (event.event === 'terminal.output') {
		const processId = str(field(payload, 'process_id'));
		if (!processId) return entries;
		const chunk = str(field(payload, 'chunk')) ?? '';
		const truncated = field(payload, 'truncated') === true;
		const index = entries.findIndex(
			(entry) => entry.kind === 'process' && entry.processId === processId
		);
		if (index === -1) {
			if (!chunk && !truncated) return entries;
			return [...entries, { kind: 'process', id: event.seq, processId, output: chunk, truncated }];
		}
		const current = entries[index];
		// `findIndex` above only matches a process entry; this tells the compiler.
		if (current.kind !== 'process') return entries;
		let output = current.output + chunk;
		if (output.length > MAX_PROCESS_CHARS) output = output.slice(-MAX_PROCESS_CHARS);
		const next: TerminalProcess = { ...current, output, truncated: current.truncated || truncated };
		return entries.map((entry, i) => (i === index ? next : entry));
	}

	return entries;
}

export function buildTerminalTranscript(
	events: readonly HermesRunEvent[]
): readonly TerminalEntry[] {
	return events.reduce<readonly TerminalEntry[]>(applyTerminalEvent, []);
}
