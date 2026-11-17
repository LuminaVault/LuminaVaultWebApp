/**
 * Follows one Hermes agent run and turns it into a readable trail plus a
 * streaming answer.
 *
 * Why a second connection rather than folding run events into the chat
 * stream: the run feed is the only one with a durable cursor. Its events are
 * persisted with a monotonic `seq` and replayed from `?after=`, it keepalives
 * every 20 seconds, and it carries approvals and stop. The chat stream has
 * none of that — no cursor and no keepalive — so re-emitting run events onto
 * it would put an unreplayable copy of a durable log on a connection that
 * cannot resume, and every reconnect would drop or duplicate tool rows.
 *
 * Modelled on `workflow-run-monitor.svelte.ts`, which already has this shape.
 * Two differences worth knowing:
 *
 *  - It reconnects. A workflow run monitor is a page you are looking at; a
 *    chat turn is something you walked away from, so dropping the connection
 *    silently would strand the answer half-written.
 *  - It dedupes on `seq`. Replay-then-live means the first frames after a
 *    reconnect are ones already held.
 *
 * The frame parser ignores SSE `event:` lines and reads only `data:`, so the
 * named `hermes.run.event` frames this endpoint sends parse with no transport
 * change.
 */
import { decodeHvJson } from '#lib/api/json-keys.js';
import {
	isTerminal,
	messageDelta,
	toTrailItem,
	type HermesRunEvent,
	type ToolTrailItem
} from '#lib/chat/tool-trail.js';
import { applyTerminalEvent, type TerminalEntry } from '#lib/chat/terminal-transcript.js';

/** Just the streaming call the follower needs.
 *
 *  Taken as a constructor argument rather than reached for via the global
 *  session: that keeps the dependency visible, and importing the session
 *  store here would drag SvelteKit's env into every consumer — including
 *  tests, which then cannot import this module at all. Callers pass
 *  `session.api`, which satisfies this shape. */
export interface RunEventSource {
	requestStream(
		path: string,
		options: {
			signal?: AbortSignal;
			timeoutMs?: number;
			onEvent?: (data: Uint8Array) => void | Promise<void>;
		}
	): Promise<void>;
}

export interface ChatRunFollowerOptions {
	/** Backoff before each retry, in milliseconds. Indexed by attempt, then
	 *  the last value repeats. */
	retryDelaysMs?: number[];
	sleep?: (ms: number) => Promise<void>;
}

const DEFAULT_RETRY_DELAYS = [500, 1_000, 2_000, 5_000, 10_000];

/** The run feed keepalives every 20s, so 70s of true silence means the
 *  connection is gone rather than the run being slow. */
const IDLE_TIMEOUT_MS = 70_000;

export type FollowerPhase = 'idle' | 'following' | 'reconnecting' | 'finished' | { failed: string };

export class ChatRunFollower {
	trail = $state<ToolTrailItem[]>([]);
	/** The assistant's answer, accumulated from deltas. */
	answer = $state('');
	phase = $state<FollowerPhase>('idle');
	/** Highest `seq` seen. The resume cursor, and the dedupe watermark. */
	lastSeq = $state(0);
	/** Set while the run is blocked on a human decision. */
	pendingApproval = $state<ToolTrailItem | null>(null);
	/** What the agent ran in its terminal, and what it printed. Empty on a
	 *  Hermes that does not stream terminal output. */
	terminal = $state<readonly TerminalEntry[]>([]);
	/** Tools the run invoked. Counted from `tool.started`, not from trail
	 *  rows: a start and its completion are both `tool` rows, so counting
	 *  rows reported every call twice. */
	toolCallCount = $state(0);
	/** The newest event applied, deltas included. What the Muse header reads
	 *  to say what the run is doing right now (`muse-state.ts`); the trail
	 *  cannot answer that, because it drops deltas and phrases tool names. */
	lastEvent = $state<HermesRunEvent | null>(null);

	private abort?: AbortController;
	private stopped = false;
	private readonly api: RunEventSource;
	private readonly retryDelaysMs: number[];
	private readonly sleep: (ms: number) => Promise<void>;

	constructor(
		readonly runID: string,
		api: RunEventSource,
		options: ChatRunFollowerOptions = {}
	) {
		this.api = api;
		this.retryDelaysMs = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS;
		this.sleep =
			options.sleep ??
			((ms: number) =>
				new Promise((resolve) => {
					setTimeout(resolve, ms);
				}));
	}

	/** Follow until the run reaches a terminal state, or `stop()` is called. */
	async follow(afterSeq = 0): Promise<void> {
		this.lastSeq = Math.max(this.lastSeq, afterSeq);
		this.stopped = false;
		let attempt = 0;

		while (!this.stopped) {
			this.abort = new AbortController();
			this.phase = attempt === 0 ? 'following' : 'reconnecting';
			let failure: unknown;
			try {
				await this.api.requestStream(`/v1/hermes/runs/${this.runID}/events?after=${this.lastSeq}`, {
					signal: this.abort.signal,
					timeoutMs: IDLE_TIMEOUT_MS,
					onEvent: (bytes) => this.ingest(bytes)
				});
				// Falling out of the stream without a terminal event means the
				// server hung up mid-run. Resume from the cursor rather than
				// treating a half-finished answer as finished.
			} catch (error) {
				if (this.stopped || this.abort.signal.aborted) return;
				failure = error;
			}
			if (this.stopped) return;

			// The attempt cap covers BOTH endings. Counting only errors let a
			// server that closes cleanly without ever sending a terminal event
			// spin here forever: each pass re-reads the same replay, every
			// frame is at or below the cursor so nothing advances, and nothing
			// ever stops it.
			attempt += 1;
			if (attempt > this.retryDelaysMs.length) {
				this.phase = { failed: failure ? this.describe(failure) : 'Lost contact with this run.' };
				return;
			}
			await this.sleep(this.retryDelaysMs[Math.min(attempt - 1, this.retryDelaysMs.length - 1)]);
		}
	}

	stop(): void {
		this.stopped = true;
		this.abort?.abort();
		this.abort = undefined;
	}

	/** Feed one raw SSE frame. Exposed so a caller replaying persisted events
	 *  uses exactly the same reducer as the live path. */
	ingest(bytes: Uint8Array): void {
		let event: HermesRunEvent;
		try {
			event = decodeHvJson<HermesRunEvent>(new TextDecoder().decode(bytes));
		} catch {
			// A frame we cannot parse is one frame, not the end of the run.
			return;
		}
		this.apply(event);
	}

	apply(event: HermesRunEvent): void {
		// Replay-then-live hands back frames already held after a reconnect.
		if (typeof event.seq !== 'number' || event.seq <= this.lastSeq) return;
		this.lastSeq = event.seq;
		this.lastEvent = event;

		if (event.event === 'tool.started') this.toolCallCount += 1;

		const terminal = applyTerminalEvent(this.terminal, event);
		if (terminal !== this.terminal) this.terminal = terminal;

		const delta = messageDelta(event);
		if (delta !== null) {
			this.answer += delta;
			return;
		}

		const item = toTrailItem(event);
		if (item) {
			this.trail = [...this.trail, item];
			if (event.event === 'approval.request') this.pendingApproval = item;
			if (event.event === 'approval.responded') this.pendingApproval = null;
		}

		if (isTerminal(event)) {
			this.pendingApproval = null;
			this.phase = 'finished';
			this.stop();
		}
	}

	get isFinished(): boolean {
		return this.phase === 'finished';
	}

	private describe(error: unknown): string {
		return error instanceof Error ? error.message : 'Lost contact with this run.';
	}
}
