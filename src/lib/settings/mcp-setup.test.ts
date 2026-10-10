import { describe, expect, it } from 'vitest';
import {
	AGENT_CLIENT_KINDS,
	agentClientLabel,
	canWrite,
	PLACEHOLDER_TOKEN,
	type AgentConnectionDTO
} from './mcp-setup';

describe('agent client labels', () => {
	it('covers every kind North ships setup for', () => {
		expect(AGENT_CLIENT_KINDS.map((option) => option.id)).toEqual([
			'claude_code',
			'codex',
			'hermes',
			'other'
		]);
		expect(agentClientLabel('claude_code')).toBe('Claude Code');
		expect(agentClientLabel('codex')).toBe('Codex');
	});

	it('keeps the placeholder obviously fake', () => {
		expect(PLACEHOLDER_TOKEN.startsWith('lv_')).toBe(false);
		expect(PLACEHOLDER_TOKEN).toContain('PASTE_YOUR_KEY_HERE');
	});
});

describe('agent key access', () => {
	const key = (access?: AgentConnectionDTO['access']): AgentConnectionDTO => ({
		id: 'k',
		name: 'laptop',
		clientKind: 'codex',
		tokenPrefix: 'lv_abcdefgh',
		createdAt: '2026-10-10T00:00:00Z',
		lastUsedAt: null,
		access
	});

	it('reads the access the server reports', () => {
		expect(canWrite(key('read'))).toBe(false);
		expect(canWrite(key('read_write'))).toBe(true);
	});

	it('treats a key from a server without the field as able to write, as it was', () => {
		expect(canWrite(key(undefined))).toBe(true);
	});
});
