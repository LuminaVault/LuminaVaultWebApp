import { describe, expect, it } from 'vitest';
import { AGENT_CLIENT_KINDS, agentClientLabel, PLACEHOLDER_TOKEN } from './mcp-setup';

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
