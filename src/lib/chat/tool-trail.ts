/**
 * Turns the raw Hermes run event feed into something a person can read.
 *
 * A port of the iOS `HermesRunTrail.swift`, deliberately kept in step with it:
 * both render the same feed, and a difference between them is a bug on one of
 * the two platforms rather than a platform difference. Keep the event handling
 * here and there identical unless there is a reason not to, and say why.
 *
 * `payload` is whatever Hermes sent, stored verbatim so a run can be replayed
 * byte-for-byte. That is the right storage decision and the wrong display one,
 * so the translation lives here.
 *
 * `message.delta` is deliberately NOT a trail row. Deltas arrive a token at a
 * time, so rows would mean hundreds of one-character entries; the follower
 * folds them into a single streaming answer instead.
 */
import type { components } from '#lib/types/generated/api.js';

export type HermesRunEvent = components['schemas']['HermesRunEvent'];

export type ToolTrailKind = 'lifecycle' | 'tool' | 'approval' | 'failure' | 'success';

export interface ToolTrailItem {
	/** The event `seq`. Monotonic per run, so it is both the resume cursor and
	 *  a stable identity across reconnects — keyed rendering relies on that. */
	id: number;
	kind: ToolTrailKind;
	title: string;
	detail: string | null;
	at: string;
}

/**
 * Reads a payload field under either spelling.
 *
 * The client decodes responses with `decodeHvJson`, which camel-cases keys
 * recursively — including inside this opaque payload. So Hermes's `tool_name`
 * arrives as `toolName` here while iOS, which does not rewrite payload keys,
 * still sees `tool_name`. Accepting both keeps this file a true port of the
 * iOS one and survives the payload being read from a raw source later.
 */
export function field(payload: unknown, ...names: string[]): unknown {
	if (payload === null || typeof payload !== 'object') return undefined;
	for (const name of names) {
		const value: unknown = Reflect.get(payload, name);
		if (value !== undefined) return value;
		const camel = name.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
		const camelValue: unknown = Reflect.get(payload, camel);
		if (camelValue !== undefined) return camelValue;
	}
	return undefined;
}

function asString(value: unknown): string | null {
	return typeof value === 'string' && value.length > 0 ? value : null;
}

function asNumber(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asBool(value: unknown): boolean {
	return value === true;
}

/** The assistant text this event contributes, if any. Folded into one
 *  streaming answer by the caller rather than shown as a step. */
export function messageDelta(event: HermesRunEvent): string | null {
	if (event.event !== 'message.delta' && event.event !== 'assistant.delta') return null;
	return asString(field(event.payload, 'delta'));
}

/** `null` for events folded elsewhere rather than shown as their own step. */
export function toTrailItem(event: HermesRunEvent): ToolTrailItem | null {
	const payload = event.payload;
	const at = event.at;
	const id = event.seq;
	const tool = () => asString(field(payload, 'tool', 'tool_name'));

	switch (event.event) {
		case 'message.delta':
		case 'assistant.delta':
		case 'message.started':
			return null;

		case 'run.started':
			return { id, kind: 'lifecycle', title: 'Run started', detail: null, at };

		case 'tool.started': {
			const name = tool();
			return {
				id,
				kind: 'tool',
				title: name ? `Running ${name}` : 'Running a tool',
				detail: asString(field(payload, 'preview')),
				at
			};
		}

		case 'tool.completed': {
			const name = tool();
			const failed = asBool(field(payload, 'error'));
			const seconds = asNumber(field(payload, 'duration'));
			return {
				id,
				kind: failed ? 'failure' : 'tool',
				title: name
					? `${name} ${failed ? 'failed' : 'finished'}`
					: failed
						? 'Tool failed'
						: 'Tool finished',
				detail: seconds === null ? null : `${seconds.toFixed(1)}s`,
				at
			};
		}

		case 'tool.failed': {
			const name = tool();
			return {
				id,
				kind: 'failure',
				title: name ? `${name} failed` : 'Tool failed',
				detail: asString(field(payload, 'error')) ?? asString(field(payload, 'preview')),
				at
			};
		}

		case 'hermes.tool.progress':
		case 'tool.progress':
		case 'reasoning.available': {
			const text =
				asString(field(payload, 'text')) ??
				asString(field(payload, 'delta')) ??
				asString(field(payload, 'preview'));
			// Progress with nothing to say is noise, not a step.
			if (!text) return null;
			return { id, kind: 'tool', title: tool() ?? 'Working', detail: text, at };
		}

		case 'approval.request':
			return {
				id,
				kind: 'approval',
				title: 'Waiting for your approval',
				detail: asString(field(payload, 'command')),
				at
			};

		case 'approval.responded': {
			const choice = asString(field(payload, 'choice'));
			return {
				id,
				kind: 'approval',
				title: choice ? `You answered ${choice}` : 'Approval answered',
				detail: null,
				at
			};
		}

		case 'run.completed':
			return { id, kind: 'success', title: 'Run finished', detail: null, at };

		case 'run.failed':
			return {
				id,
				kind: 'failure',
				title: 'Run failed',
				detail: asString(field(payload, 'error')),
				at
			};

		case 'run.cancelled':
			return { id, kind: 'lifecycle', title: 'Run stopped', detail: null, at };

		case 'error':
			return {
				id,
				kind: 'failure',
				title: 'Hermes reported an error',
				detail: asString(field(payload, 'message')) ?? asString(field(payload, 'error')),
				at
			};

		default:
			// Anything Hermes gains later still shows, named, rather than
			// vanishing from the trail. Silently dropping it would make a new
			// upstream event look like a gap in the run.
			return { id, kind: 'lifecycle', title: event.event, detail: null, at };
	}
}

/** Terminal run statuses — the follower stops once one of these arrives. */
export const TERMINAL_RUN_EVENTS = new Set(['run.completed', 'run.failed', 'run.cancelled']);

export function isTerminal(event: HermesRunEvent): boolean {
	return TERMINAL_RUN_EVENTS.has(event.event) || event.event.startsWith('watcher.');
}
