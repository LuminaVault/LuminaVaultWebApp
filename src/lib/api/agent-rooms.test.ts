import { describe, expect, it } from 'vitest';
import type { RequestOptions, StreamRequestOptions } from '#lib/api/client.js';
import {
	agentRoomsPaths,
	chainEndCopy,
	createRoom,
	mergeMessage,
	parseRoomEvent,
	postRoomMessage,
	stopRoom,
	type AgentRoomMessage,
	type AgentRoomStreamEvent,
	type AgentRoomsApi
} from './agent-rooms';

class FakeApi implements AgentRoomsApi {
	calls: { path: string; options?: RequestOptions }[] = [];
	frames: string[] = [];

	async request<T>(path: string, options?: RequestOptions): Promise<T> {
		this.calls.push({ path, options });
		return {} as T;
	}

	async requestStream(path: string, options?: StreamRequestOptions): Promise<void> {
		this.calls.push({ path, options });
		for (const frame of this.frames) {
			await options?.onEvent?.(new TextEncoder().encode(frame));
		}
	}
}

const message = (id: string, body: string): AgentRoomMessage => ({
	id,
	authorKind: 'agent',
	body
});

describe('agent room api', () => {
	it('creates, stops and posts on the right routes', async () => {
		const api = new FakeApi();
		await createRoom(api, {
			title: 'Trip',
			members: [{ instanceID: 'central', profile: 'research' }]
		});
		await stopRoom(api, 'r1');
		await postRoomMessage(api, 'r1', '@research go', () => {});
		expect(api.calls.map((c) => [c.path, c.options?.method])).toEqual([
			['/v1/agents/rooms', 'POST'],
			['/v1/agents/rooms/r1/stop', 'POST'],
			['/v1/agents/rooms/r1/messages', 'POST']
		]);
		expect(api.calls[2].options?.body).toEqual({ body: '@research go' });
	});

	it('delivers stream frames in order and skips junk', async () => {
		const api = new FakeApi();
		api.frames = [
			JSON.stringify({ kind: 'message', message: message('m1', 'hi') }),
			'not json',
			JSON.stringify({ kind: 'thinking', memberID: 'a' }),
			JSON.stringify({ kind: 'done', reason: 'idle' })
		];
		const seen: AgentRoomStreamEvent[] = [];
		await postRoomMessage(api, 'r1', 'hi', (event) => seen.push(event));
		expect(seen.map((e) => e.kind)).toEqual(['message', 'thinking', 'done']);
	});

	it('escapes room ids', () => {
		expect(agentRoomsPaths.messages('a/b')).toBe('/v1/agents/rooms/a%2Fb/messages');
	});
});

describe('room helpers', () => {
	it('parses only real stream events', () => {
		expect(parseRoomEvent('{"kind":"done","reason":"budget"}')?.reason).toBe('budget');
		expect(parseRoomEvent('{"kind":"other"}')).toBeNull();
		expect(parseRoomEvent('')).toBeNull();
	});

	it('merges a message by id without duplicating it', () => {
		const list = [message('a', 'one'), message('b', 'two')];
		expect(mergeMessage(list, message('c', 'three')).map((m) => m.id)).toEqual(['a', 'b', 'c']);
		expect(mergeMessage(list, message('a', 'edited')).map((m) => m.body)).toEqual([
			'edited',
			'two'
		]);
	});

	it('explains why a chain stopped, and says nothing when it simply ended', () => {
		expect(chainEndCopy('turn_cap')).toContain('Paused after 6');
		expect(chainEndCopy('stopped')).toBe('Stopped.');
		expect(chainEndCopy('idle')).toBeNull();
	});
});
