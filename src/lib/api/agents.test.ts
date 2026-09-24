import { describe, expect, it } from 'vitest';
import type { RequestOptions } from '#lib/api/client.js';
import {
	agentsPaths,
	getAgentSessionMessages,
	listAgentInstances,
	listAgentSessions,
	sourceLabel,
	toolCallNames,
	type AgentsApi
} from './agents';

class FakeApi implements AgentsApi {
	calls: { path: string; options?: RequestOptions }[] = [];

	async request<T>(path: string, options?: RequestOptions): Promise<T> {
		this.calls.push({ path, options });
		return {} as T;
	}
}

describe('agentsPaths', () => {
	it('omits empty filters', () => {
		expect(agentsPaths.sessions()).toBe('/v1/agents/sessions');
		expect(agentsPaths.sessions({ profile: '', live: false })).toBe('/v1/agents/sessions');
	});

	it('encodes every filter', () => {
		expect(
			agentsPaths.sessions({ instance: 'byo', profile: 'mac-mcp', source: 'telegram', live: true })
		).toBe('/v1/agents/sessions?instance=byo&profile=mac-mcp&source=telegram&live=true');
	});

	it('escapes session ids and profiles in the log path', () => {
		expect(agentsPaths.messages('byo', 'a/b c', 'mac mcp')).toBe(
			'/v1/agents/instances/byo/sessions/a%2Fb%20c/messages?profile=mac%20mcp'
		);
		expect(agentsPaths.messages('central', 'x', null)).toBe(
			'/v1/agents/instances/central/sessions/x/messages'
		);
	});
});

describe('agents api', () => {
	it('calls the right routes with GET', async () => {
		const api = new FakeApi();
		await listAgentInstances(api);
		await listAgentSessions(api, { live: true });
		await getAgentSessionMessages(api, 'byo', 'tg_1', 'default');
		expect(api.calls.map((c) => c.path)).toEqual([
			'/v1/agents/instances',
			'/v1/agents/sessions?live=true',
			'/v1/agents/instances/byo/sessions/tg_1/messages?profile=default'
		]);
		expect(api.calls.every((c) => c.options?.method === undefined)).toBe(true);
	});
});

describe('toolCallNames', () => {
	it('reads OpenAI-style tool calls', () => {
		const raw = JSON.stringify([
			{ id: '1', function: { name: 'calendar_query' } },
			{ id: '2', function: { name: 'reminder_create' } }
		]);
		expect(toolCallNames(raw)).toEqual(['calendar_query', 'reminder_create']);
	});

	it('never throws on odd input', () => {
		expect(toolCallNames(null)).toEqual([]);
		expect(toolCallNames('not json')).toEqual([]);
		expect(toolCallNames('{"a":1}')).toEqual([]);
		expect(toolCallNames('[{"function":{}}]')).toEqual([]);
	});
});

describe('sourceLabel', () => {
	it('names known platforms and passes unknown ones through', () => {
		expect(sourceLabel('telegram')).toBe('Telegram');
		expect(sourceLabel('app')).toBe('LuminaVault app');
		expect(sourceLabel('matrix')).toBe('matrix');
	});
});
