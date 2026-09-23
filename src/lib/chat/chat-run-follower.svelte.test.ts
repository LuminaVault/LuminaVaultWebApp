import { describe, expect, it, vi } from 'vitest';
import { ChatRunFollower, type RunEventSource } from './chat-run-follower.svelte';
import type { HermesRunEvent } from './tool-trail';

function frame(event: Partial<HermesRunEvent> & { event: string; seq: number }): Uint8Array {
	const full = { runID: 'run-1', at: '2026-09-17T12:00:00Z', payload: {}, ...event };
	return new TextEncoder().encode(JSON.stringify(full));
}

/** Replays a fixed script of frames, then returns. Records the paths it was
 *  asked for so cursor behaviour is observable. */
function scripted(scripts: Array<Array<Uint8Array> | Error>): RunEventSource & { paths: string[] } {
	let call = 0;
	const paths: string[] = [];
	return {
		paths,
		async requestStream(path, options) {
			paths.push(path);
			const script = scripts[Math.min(call, scripts.length - 1)];
			call += 1;
			if (script instanceof Error) throw script;
			for (const bytes of script) await options.onEvent?.(bytes);
		}
	};
}

const noSleep = () => Promise.resolve();

describe('ChatRunFollower', () => {
	it('accumulates deltas into one answer instead of one row each', async () => {
		const api = scripted([
			[
				frame({ event: 'message.delta', seq: 1, payload: { delta: 'Hel' } }),
				frame({ event: 'message.delta', seq: 2, payload: { delta: 'lo' } }),
				frame({ event: 'run.completed', seq: 3 })
			]
		]);
		const follower = new ChatRunFollower('run-1', api, { sleep: noSleep });
		await follower.follow();

		expect(follower.answer).toBe('Hello');
		expect(follower.trail.map((item) => item.title)).toEqual(['Run finished']);
	});

	it('keeps the newest event, deltas included, and ignores replayed ones', () => {
		const follower = new ChatRunFollower('run-1', scripted([[]]), { sleep: noSleep });
		expect(follower.lastEvent).toBeNull();

		follower.ingest(frame({ event: 'tool.started', seq: 1, payload: { tool: 'web_search' } }));
		expect(follower.lastEvent?.event).toBe('tool.started');

		follower.ingest(frame({ event: 'message.delta', seq: 2, payload: { delta: 'Hi' } }));
		expect(follower.lastEvent?.event).toBe('message.delta');

		// A replayed frame after a reconnect is not news.
		follower.ingest(frame({ event: 'tool.started', seq: 1, payload: { tool: 'web_search' } }));
		expect(follower.lastEvent?.seq).toBe(2);
	});

	it('builds a trail from tool events', async () => {
		const api = scripted([
			[
				frame({ event: 'tool.started', seq: 1, payload: { tool: 'bash' } }),
				frame({ event: 'tool.completed', seq: 2, payload: { tool: 'bash', duration: 1.2 } }),
				frame({ event: 'run.completed', seq: 3 })
			]
		]);
		const follower = new ChatRunFollower('run-1', api, { sleep: noSleep });
		await follower.follow();

		expect(follower.trail.map((item) => item.title)).toEqual([
			'Running bash',
			'bash finished',
			'Run finished'
		]);
	});

	// Replay-then-live means the first frames after a reconnect are ones we
	// already hold. Without the watermark every reconnect duplicates rows.
	it('ignores frames at or below the cursor', async () => {
		const api = scripted([
			[
				frame({ event: 'tool.started', seq: 5, payload: { tool: 'bash' } }),
				frame({ event: 'tool.started', seq: 5, payload: { tool: 'bash' } }),
				frame({ event: 'tool.started', seq: 3, payload: { tool: 'stale' } }),
				frame({ event: 'run.completed', seq: 6 })
			]
		]);
		const follower = new ChatRunFollower('run-1', api, { sleep: noSleep });
		await follower.follow();

		expect(follower.trail).toHaveLength(2);
		expect(follower.lastSeq).toBe(6);
	});

	it('resumes from the cursor after a dropped connection', async () => {
		const api = scripted([
			[frame({ event: 'tool.started', seq: 4, payload: { tool: 'bash' } })],
			[frame({ event: 'run.completed', seq: 9 })]
		]);
		const follower = new ChatRunFollower('run-1', api, { sleep: noSleep });
		await follower.follow();

		expect(api.paths[0]).toContain('after=0');
		expect(api.paths[1]).toContain('after=4');
		expect(follower.phase).toBe('finished');
	});

	it('starts from a supplied cursor when resuming an existing turn', async () => {
		const api = scripted([[frame({ event: 'run.completed', seq: 12 })]]);
		const follower = new ChatRunFollower('run-1', api, { sleep: noSleep });
		await follower.follow(11);
		expect(api.paths[0]).toContain('after=11');
	});

	it('retries a failing connection, then gives up with a reason', async () => {
		const api = scripted([new Error('network down')]);
		const sleep = vi.fn(noSleep);
		const follower = new ChatRunFollower('run-1', api, {
			sleep,
			retryDelaysMs: [1, 2]
		});
		await follower.follow();

		expect(sleep).toHaveBeenCalledTimes(2);
		expect(follower.phase).toEqual({ failed: 'network down' });
	});

	it('stops following once the run is terminal', async () => {
		// Without this the follower would reconnect forever to a finished run.
		for (const terminal of ['run.completed', 'run.failed', 'run.cancelled']) {
			const api = scripted([[frame({ event: terminal, seq: 1 })]]);
			const follower = new ChatRunFollower('run-1', api, { sleep: noSleep });
			await follower.follow();
			expect(follower.isFinished, terminal).toBe(true);
			expect(api.paths, terminal).toHaveLength(1);
		}
	});

	it('treats a synthesised watcher event as terminal', async () => {
		// The server emits `watcher.*` when Hermes never sent a terminal state.
		const api = scripted([[frame({ event: 'watcher.timeout', seq: 1 })]]);
		const follower = new ChatRunFollower('run-1', api, { sleep: noSleep });
		await follower.follow();
		expect(follower.isFinished).toBe(true);
	});

	it('exposes a pending approval and clears it once answered', async () => {
		const api = scripted([
			[
				frame({ event: 'approval.request', seq: 1, payload: { command: 'rm -rf build' } }),
				frame({ event: 'approval.responded', seq: 2, payload: { choice: 'allow' } }),
				frame({ event: 'run.completed', seq: 3 })
			]
		]);
		const follower = new ChatRunFollower('run-1', api, { sleep: noSleep });
		await follower.follow();
		expect(follower.pendingApproval).toBeNull();
	});

	it('holds the approval while the run is blocked on it', async () => {
		const follower = new ChatRunFollower('run-1', scripted([[]]), { sleep: noSleep });
		follower.apply({
			runID: 'r',
			seq: 1,
			event: 'approval.request',
			payload: { command: 'rm -rf build' },
			at: '2026-09-17T12:00:00Z'
		});
		expect(follower.pendingApproval?.detail).toBe('rm -rf build');
	});

	it('skips an unparseable frame rather than ending the run', async () => {
		const api = scripted([
			[
				new TextEncoder().encode('{not json'),
				frame({ event: 'tool.started', seq: 1, payload: { tool: 'bash' } }),
				frame({ event: 'run.completed', seq: 2 })
			]
		]);
		const follower = new ChatRunFollower('run-1', api, { sleep: noSleep });
		await follower.follow();

		expect(follower.trail).toHaveLength(2);
		expect(follower.isFinished).toBe(true);
	});

	it('stop() during a run prevents any further reconnect', async () => {
		const api: RunEventSource & { paths: string[] } = {
			paths: [],
			async requestStream(path) {
				api.paths.push(path);
				follower.stop();
			}
		};
		const follower = new ChatRunFollower('run-1', api, { sleep: noSleep });
		await follower.follow();
		expect(api.paths).toHaveLength(1);
	});

	// Counting only errors let a server that closes cleanly without ever
	// sending a terminal event spin forever: each pass replays the same
	// frames, every one is at or below the cursor, and nothing advances.
	it('gives up when the stream keeps closing without a terminal event', async () => {
		const api = scripted([[frame({ event: 'tool.started', seq: 1, payload: { tool: 'bash' } })]]);
		const follower = new ChatRunFollower('run-1', api, {
			sleep: noSleep,
			retryDelaysMs: [1, 2]
		});
		await follower.follow();

		expect(api.paths).toHaveLength(3);
		expect(follower.phase).toEqual({ failed: 'Lost contact with this run.' });
	});
});
