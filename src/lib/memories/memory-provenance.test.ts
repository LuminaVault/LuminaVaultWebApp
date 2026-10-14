import { describe, expect, it } from 'vitest';
import { describeContribution, kindLabel, type MemoryContribution } from './memory-provenance';

const base: MemoryContribution = {
	id: 'c1',
	operation: 'create',
	actor: 'model',
	source: 'manual',
	createdAt: '2026-10-14T00:00:00Z'
};

describe('memory kind labels', () => {
	it('labels known kinds and leaves the rest unclassified', () => {
		expect(kindLabel('decision')).toBe('Decision');
		expect(kindLabel(undefined)).toBeNull();
		expect(kindLabel('hunch')).toBeNull();
	});
});

describe('who saved a memory', () => {
	it('names the agent client and the key the user named', () => {
		const saved = { ...base, model: { provider: 'mcp:claude_code', model: 'work laptop' } };
		expect(describeContribution(saved)).toBe('Saved by Claude Code (work laptop)');
	});

	it('does not show the placeholder name of a session caller', () => {
		const saved = { ...base, model: { provider: 'mcp', model: 'session' } };
		expect(describeContribution(saved)).toBe('Saved by an agent');
	});

	it('says the user made a change, and where', () => {
		expect(describeContribution({ ...base, actor: 'user', operation: 'update' })).toBe(
			'Edited by you'
		);
		expect(describeContribution({ ...base, actor: 'user', source: 'vault' })).toBe(
			'Saved by you in a note'
		);
	});

	it('explains model-made memories by their source', () => {
		expect(describeContribution({ ...base, source: 'knowledge_compile' })).toBe(
			'Saved by Lumina from your notes'
		);
		expect(describeContribution({ ...base, source: 'chat' })).toBe('Saved from a chat answer');
		expect(describeContribution({ ...base, actor: 'system', source: 'legacy' })).toBe(
			'Saved before sources were tracked'
		);
	});
});
