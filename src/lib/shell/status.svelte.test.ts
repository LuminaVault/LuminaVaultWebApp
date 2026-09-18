/**
 * The live-state registry behind the status bar.
 *
 * The two behaviours that matter are both about not lying: a reconnecting
 * follower must not count as a second agent, and a dropped follower must stop
 * counting at all. Getting the second one wrong leaves the bar claiming an
 * agent is working for the rest of the session, which is worse than showing
 * nothing — it is the kind of wrong that teaches people to ignore the bar.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { connection, shellActivity } from './status.svelte';

function run(runID: string, conversationID: string | null = 'c1') {
	return { runID, conversationID, startedAt: 0 };
}

beforeEach(() => {
	shellActivity.clear();
	connection.sync(true);
});

describe('shellActivity', () => {
	it('is quiet with nothing running', () => {
		expect(shellActivity.busy).toBe(false);
		expect(shellActivity.runs).toHaveLength(0);
	});

	it('reports a run while it is in flight', () => {
		shellActivity.begin(run('r1'));
		expect(shellActivity.busy).toBe(true);
		expect(shellActivity.runs[0].conversationID).toBe('c1');
	});

	// A follower that loses its connection resumes the same run from its
	// cursor. Counting that again would show "2 agents working" for one turn.
	it('counts a run once however many times it is begun', () => {
		shellActivity.begin(run('r1'));
		shellActivity.begin(run('r1'));
		expect(shellActivity.runs).toHaveLength(1);
	});

	it('tracks several runs independently', () => {
		shellActivity.begin(run('r1'));
		shellActivity.begin(run('r2', 'c2'));
		shellActivity.end('r1');

		expect(shellActivity.runs.map((r) => r.runID)).toEqual(['r2']);
		expect(shellActivity.busy).toBe(true);
	});

	it('ending the last run goes quiet again', () => {
		shellActivity.begin(run('r1'));
		shellActivity.end('r1');
		expect(shellActivity.busy).toBe(false);
	});

	it('ending a run it never knew about changes nothing', () => {
		shellActivity.begin(run('r1'));
		shellActivity.end('nope');
		expect(shellActivity.runs).toHaveLength(1);
	});

	it('clears everything at once', () => {
		shellActivity.begin(run('r1'));
		shellActivity.begin(run('r2'));
		shellActivity.clear();
		expect(shellActivity.busy).toBe(false);
	});
});

describe('connection', () => {
	it('follows the browser events', () => {
		const target = new EventTarget() as unknown as Window;
		const stop = connection.listen(target);

		target.dispatchEvent(new Event('offline'));
		expect(connection.online).toBe(false);

		target.dispatchEvent(new Event('online'));
		expect(connection.online).toBe(true);

		stop();
	});

	// A layout that remounts would otherwise stack listeners, and every
	// transition would be handled once per mount.
	it('stops listening after teardown', () => {
		const target = new EventTarget() as unknown as Window;
		connection.listen(target)();

		target.dispatchEvent(new Event('offline'));
		expect(connection.online).toBe(true);
	});
});
