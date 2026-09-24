/**
 * What the Muse header says Hermie is doing, as a pure function of what the
 * chat already knows.
 *
 * The vocabulary and the copy are the Muse chat contract's ("Avatar states +
 * status copy", `apps/_reviews/muse-chat-contract.md`), shared by all four
 * apps. The copy lives here and nowhere else so a copy change is one edit and
 * one test run, and so the precedence questions — a tool label against "is
 * writing", a failed run against a focused composer — are answered once, in a
 * table a test can enumerate without a browser.
 *
 * ## Inputs
 *
 * - `phase`, the view model's `ChatPhase`.
 * - `lastTrailEvent`, the newest event on the Hermes run feed for the turn on
 *   screen, deltas included. Only a delegated turn has one. It is the raw
 *   event rather than a trail row because trail rows drop deltas and bake the
 *   tool name into English, and both are what this function reads.
 * - `composerFocused`, which also covers dictation: both are "Hermie is
 *   listening to you".
 * - `hasAnswerText`, whether tokens have arrived on the chat stream itself.
 *   The run feed says the same thing with `message.delta`.
 * - `celebrating`, held by the view model for `MUSE_CELEBRATE_MS` after a
 *   turn succeeds. The timer is the caller's; this file does not tick.
 *
 * ## Precedence, highest first
 *
 *  1. **failed** — a failed phase, or a run whose last word was `run.failed`
 *     or a `watcher.*` give-up.
 *     A failed run still settles the phase to `idle` (the answer so far is
 *     committed), so the event is the only place the failure survives.
 *  2. **working** — any busy phase. On a delegated turn the run feed decides
 *     the copy; on a direct stream it is thinking until the first token and
 *     writing after.
 *  3. **celebrating** — the payoff for a finished turn, briefly.
 *  4. **listening** — the composer has focus or dictation is running.
 *  5. **idle** — "Ready".
 */
import type { ChatPhase } from '#lib/chat/types.js';
import type { HermesRunEvent } from '#lib/chat/tool-trail.js';
import { field } from '#lib/chat/tool-trail.js';
import type { HermieState } from '#lib/onboarding/hermie-state.js';

export type MuseState = 'idle' | 'listening' | 'working' | 'celebrating' | 'failed';

export interface MuseView {
	state: MuseState;
	/** The line under the name, without the name: "is thinking", "Ready". */
	status: string;
}

export interface MuseInput {
	phase: ChatPhase;
	lastTrailEvent?: HermesRunEvent | null;
	composerFocused?: boolean;
	hasAnswerText?: boolean;
	celebrating?: boolean;
}

/** How long the header celebrates a finished turn before going back to idle. */
export const MUSE_CELEBRATE_MS = 1_200;

/** The contract caps a tool label at 32 characters. */
export const MUSE_TOOL_LABEL_MAX = 32;

export const MUSE_COPY = {
	ready: 'Ready',
	listening: 'is listening',
	thinking: 'is thinking',
	writing: 'is writing',
	stillWorking: 'is still working — you can leave',
	awaitingApproval: 'is waiting for your approval',
	snag: 'hit a snag'
} as const;

/**
 * Verb phrases for the tools Hermes ships. Keyed by the name on the wire;
 * `bash` is the same tool under the name some Hermes builds use.
 */
const TOOL_PHRASES: Record<string, string> = {
	terminal: 'running a command',
	bash: 'running a command',
	execute_code: 'running code',
	process: 'checking a process',
	web_search: 'searching the web',
	web_extract: 'reading a web page',
	browser_navigate: 'browsing the web',
	browser_snapshot: 'browsing the web',
	browser_click: 'browsing the web',
	browser_type: 'browsing the web',
	browser_scroll: 'browsing the web',
	browser_vision: 'looking at a page',
	read_file: 'reading a file',
	write_file: 'writing a file',
	patch: 'editing a file',
	search_files: 'searching files',
	grep: 'searching files',
	vision_analyze: 'looking at an image',
	image_generate: 'making an image',
	text_to_speech: 'recording audio',
	memory: 'checking its memory',
	session_search: 'searching past chats',
	skill_view: 'reading a skill',
	skills_list: 'checking its skills',
	skill_manage: 'updating a skill',
	todo: 'planning the steps',
	delegate_task: 'handing off a task',
	send_message: 'sending a message',
	cronjob: 'scheduling a job',
	clarify: 'asking you something'
};

/**
 * "is {label}" for a tool, as a verb phrase of at most `MUSE_TOOL_LABEL_MAX`
 * characters. A tool this table does not know still gets a readable line —
 * "using gmail search" — rather than falling back to "is thinking", which
 * would hide that something specific is happening.
 */
export function toolLabel(tool: string): string {
	const known = TOOL_PHRASES[tool];
	if (known) return known;
	const name = tool
		.replace(/^mcp[_:]+/i, '')
		.replace(/[_\-.:/]+/g, ' ')
		.replace(/([a-z])([A-Z])/g, '$1 $2')
		.replace(/\s+/g, ' ')
		.trim()
		.toLowerCase();
	return clamp(name ? `using ${name}` : 'using a tool');
}

function clamp(label: string): string {
	if (label.length <= MUSE_TOOL_LABEL_MAX) return label;
	return `${label.slice(0, MUSE_TOOL_LABEL_MAX - 1).trimEnd()}…`;
}

function toolName(event: HermesRunEvent): string | null {
	const value = field(event.payload, 'tool', 'tool_name');
	return typeof value === 'string' && value.length > 0 ? value : null;
}

/** The status a delegated turn shows, read off the newest run event. */
function delegatedStatus(event: HermesRunEvent | null | undefined): string {
	if (!event) return MUSE_COPY.stillWorking;
	switch (event.event) {
		case 'message.delta':
		case 'assistant.delta':
			return MUSE_COPY.writing;
		case 'reasoning.available':
		case 'message.started':
			return MUSE_COPY.thinking;
		case 'approval.request':
			return MUSE_COPY.awaitingApproval;
		case 'tool.started':
		case 'tool.progress':
		case 'hermes.tool.progress': {
			const name = toolName(event);
			return name ? `is ${toolLabel(name)}` : MUSE_COPY.stillWorking;
		}
		default:
			// run.started, tool.completed, approval.responded, anything newer:
			// the run is between steps, and the user can walk away from it.
			return MUSE_COPY.stillWorking;
	}
}

function isBusy(phase: ChatPhase): boolean {
	return phase === 'starting' || phase === 'streaming' || phase === 'delegated';
}

/**
 * A run that ended badly. `watcher.*` is LuminaVault's own terminal event for
 * a run it lost track of (`watcher.lost`) or gave up on (`watcher.timeout`);
 * neither delivered an answer, so neither is a success.
 */
function isFailedRun(event: HermesRunEvent | null): boolean {
	return event !== null && (event.event === 'run.failed' || event.event.startsWith('watcher.'));
}

export function museState(input: MuseInput): MuseView {
	const { phase, lastTrailEvent = null } = input;

	if (typeof phase === 'object' || isFailedRun(lastTrailEvent)) {
		return { state: 'failed', status: MUSE_COPY.snag };
	}

	if (isBusy(phase)) {
		if (phase === 'delegated') {
			return { state: 'working', status: delegatedStatus(lastTrailEvent) };
		}
		return {
			state: 'working',
			status: input.hasAnswerText ? MUSE_COPY.writing : MUSE_COPY.thinking
		};
	}

	if (input.celebrating) return { state: 'celebrating', status: MUSE_COPY.ready };
	if (input.composerFocused) return { state: 'listening', status: MUSE_COPY.listening };
	return { state: 'idle', status: MUSE_COPY.ready };
}

/**
 * The mascot pose for a Muse state. The contract has no "working" or
 * "listening" art: those are the idle art, and the header's ring carries
 * "working". A failure is the idle art too — the words carry the snag.
 */
export function museMascotState(state: MuseState): HermieState {
	return state === 'celebrating' ? 'celebrating' : 'idle';
}
