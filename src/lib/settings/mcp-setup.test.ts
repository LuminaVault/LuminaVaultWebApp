import { describe, expect, it } from 'vitest';
import {
	AGENT_CLIENT_KINDS,
	agentClientLabel,
	canWrite,
	mcpUrl,
	museMessage,
	PLACEHOLDER_TOKEN,
	SIGN_IN_PRESETS,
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

describe('the message for Muse', () => {
	it('carries the address and where the key goes, but no key', () => {
		const message = museMessage('https://api.example.test/v1/mcp');
		expect(message).toContain('at https://api.example.test/v1/mcp.');
		expect(message).toContain('secure credential prompt');
		expect(message).toContain('Bearer <key>');
		expect(message).toContain('named LuminaVault');
		expect(message).not.toContain('lv_');
	});
});

describe('the public MCP address', () => {
	it('puts the MCP path on the API origin', () => {
		expect(mcpUrl('https://api.luminavault.fyi')).toBe('https://api.luminavault.fyi/v1/mcp');
	});

	it('does not double a trailing slash', () => {
		expect(mcpUrl('https://api.example.test/')).toBe('https://api.example.test/v1/mcp');
		expect(mcpUrl(' https://api.example.test// ')).toBe('https://api.example.test/v1/mcp');
	});
});

describe('apps that sign in', () => {
	it('never ask for a key, and are not key kinds the iOS app would fail to read', () => {
		expect(SIGN_IN_PRESETS.map((preset) => preset.id)).toEqual(['chatgpt', 'gemini', 'claude']);
		const kinds: string[] = AGENT_CLIENT_KINDS.map((option) => option.id);
		for (const preset of SIGN_IN_PRESETS) {
			expect(kinds).not.toContain(preset.id);
			expect(preset.steps.join(' ')).not.toMatch(/\bkey\b/i);
		}
	});
});
