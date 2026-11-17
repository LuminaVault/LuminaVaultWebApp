import { describe, expect, it, vi } from 'vitest';
import type { BrainEdge, BrainGraph, BrainNode } from './brain-api';
import { defaultFilters, visibleGraph } from './graph-model';
import {
	askQuery,
	chipLabel,
	explainQuery,
	explainTarget,
	runTrayAction,
	trayActions,
	withReasoning,
	type TrayActionID,
	type TrayContext
} from './tray-actions';

const VAULT = 'AAAAAAAA-1111-4111-8111-000000000001';
const OTHER_VAULT = 'BBBBBBBB-1111-4111-8111-000000000002';
const item = (n: number) => `CCCCCCCC-0000-4000-8000-${String(n).padStart(12, '0')}`;

function note(n: number, kind: 'note' | 'memory' = 'note', label = `Item ${n}`): BrainNode {
	return { id: item(n), kind, label, vaultID: VAULT, weight: 1 };
}

function entity(key: string, refs: BrainNode['refs']): BrainNode {
	return { id: `entity:${key}`, kind: 'entity', label: key, weight: 2, refs };
}

const tag: BrainNode = { id: 'tag:migration', kind: 'tag', label: 'migration', weight: 3 };

const graph: BrainGraph = {
	generatedAt: '2026-11-11T00:00:00Z',
	truncated: false,
	vaults: [{ id: VAULT, name: 'Personal', personal: true }],
	nodes: [note(1), note(2, 'memory'), note(3), tag],
	edges: [
		{ from: item(1), to: 'tag:migration', kind: 'tag' },
		{ from: item(2), to: 'tag:migration', kind: 'tag' },
		{ from: item(3), to: 'tag:migration', kind: 'tag' },
		{ from: item(1), to: item(2), kind: 'link' }
	] satisfies BrainEdge[]
} as BrainGraph;

const visible = visibleGraph(graph, defaultFilters());

function action(nodes: BrainNode[], id: TrayActionID) {
	const found = trayActions(nodes, visible.index).find((a) => a.id === id);
	if (!found) throw new Error(`no ${id}`);
	return found;
}

describe('trayActions', () => {
	it('always lists the same five actions, in the same order', () => {
		for (const nodes of [[note(1)], [note(1), note(2)], [tag], [note(1), note(2), note(3)]]) {
			expect(trayActions(nodes, visible.index).map((a) => a.label)).toEqual([
				'Open',
				'Focus',
				'Select group',
				'Explain connection',
				'Ask'
			]);
		}
	});

	it('enables Open for exactly one note or memory, never for a hub', () => {
		expect(action([note(1)], 'open').enabled).toBe(true);
		expect(action([note(2, 'memory')], 'open').enabled).toBe(true);
		expect(action([tag], 'open').enabled).toBe(false);
		expect(action([note(1), note(2)], 'open').enabled).toBe(false);
	});

	it('enables Focus for exactly one point of any kind', () => {
		expect(action([note(1)], 'focus').enabled).toBe(true);
		expect(action([tag], 'focus').enabled).toBe(true);
		expect(action([note(1), tag], 'focus').enabled).toBe(false);
	});

	it('enables Select group for exactly one hub', () => {
		expect(action([tag], 'group').enabled).toBe(true);
		expect(action([note(1)], 'group').enabled).toBe(false);
		expect(action([tag, note(1)], 'group').enabled).toBe(false);
	});

	it('disables Select group when none of the hub’s members are showing', () => {
		const bare = { byID: new Map([[tag.id, tag]]), neighbours: new Map(), edgesOf: new Map() };
		const group = trayActions([tag], bare).find((a) => a.id === 'group');
		expect(group?.enabled).toBe(false);
		expect(group?.reason).toBe('No notes in this group are showing');
		expect(trayActions([tag], null).find((a) => a.id === 'group')?.enabled).toBe(false);
	});

	it('enables Explain connection for exactly two', () => {
		expect(action([note(1)], 'explain').enabled).toBe(false);
		expect(action([note(1), tag], 'explain').enabled).toBe(true);
		expect(action([note(1), note(2), note(3)], 'explain').enabled).toBe(false);
	});

	it('enables Ask for any selection', () => {
		expect(action([note(1)], 'ask').enabled).toBe(true);
		expect(action([note(1), note(2), note(3), tag], 'ask').enabled).toBe(true);
	});

	it('gives every disabled action a reason and no enabled one', () => {
		for (const nodes of [[note(1)], [tag], [note(1), note(2)], [note(1), note(2), note(3)]]) {
			const actions = trayActions(nodes, visible.index);
			for (const a of actions.filter((each) => each.enabled)) expect(a.reason).toBeNull();
			for (const a of actions.filter((each) => !each.enabled)) expect(a.reason).toMatch(/\w/);
		}
		expect(action([note(1)], 'explain').reason).toBe('Select exactly two to explain a connection');
	});
});

describe('runTrayAction', () => {
	function context(): TrayContext & { calls: string[] } {
		const calls: string[] = [];
		return {
			calls,
			index: visible.index,
			activeVaultID: VAULT.toLowerCase(),
			select: vi.fn((ids: string[]) => calls.push(`select ${[...ids].sort().join(',')}`)),
			focus: vi.fn((id: string) => calls.push(`focus ${id}`)),
			open: vi.fn((node: BrainNode) => calls.push(`open ${node.id}`)),
			explain: vi.fn((from: string, to: string) => calls.push(`explain ${from} ${to}`)),
			ask: vi.fn((query: string, send: boolean) => calls.push(`ask ${send} ${query}`))
		};
	}

	it('does nothing for a disabled action', () => {
		const ctx = context();
		expect(runTrayAction('open', [tag], ctx)).toBe(false);
		expect(runTrayAction('explain', [note(1)], ctx)).toBe(false);
		expect(ctx.calls).toEqual([]);
	});

	it('opens one note, focuses one point and selects a hub’s group', () => {
		const ctx = context();
		runTrayAction('open', [note(2, 'memory')], ctx);
		runTrayAction('focus', [tag], ctx);
		runTrayAction('group', [tag], ctx);
		expect(ctx.calls).toEqual([
			`open ${item(2)}`,
			'focus tag:migration',
			`select ${[item(1), item(2), item(3)].sort().join(',')}`
		]);
	});

	it('explains two entity hubs by their refs in the active vault', () => {
		const ctx = context();
		const a = entity('hermes', [{ vaultID: VAULT, id: 'k-1' }]);
		const b = entity('cloudflare', [{ vaultID: VAULT, id: 'k-2' }]);
		runTrayAction('explain', [a, b], ctx);
		expect(ctx.calls).toEqual(['explain k-1 k-2']);
	});

	it('asks a sent question for two points it cannot explain directly', () => {
		const ctx = context();
		runTrayAction('explain', [note(1, 'note', 'Alpha'), note(3, 'note', 'Beta')], ctx);
		expect(ctx.calls).toEqual(['ask true How are "Alpha" and "Beta" connected?']);
	});

	it('prefills Ask without sending it', () => {
		const ctx = context();
		runTrayAction('ask', [note(1, 'note', 'Alpha'), tag], ctx);
		expect(ctx.calls).toEqual(['ask false What connects Alpha, migration?']);
	});
});

describe('explainTarget', () => {
	const a = entity('hermes', [
		{ vaultID: OTHER_VAULT, id: 'other-a' },
		{ vaultID: VAULT, id: 'k-a' }
	]);
	const b = entity('cloudflare', [{ vaultID: VAULT, id: 'k-b' }]);

	it('returns both refs in the active vault', () => {
		expect(explainTarget(a, b, VAULT)).toEqual({ from: 'k-a', to: 'k-b' });
	});

	it('compares vault ids case-insensitively', () => {
		expect(explainTarget(a, b, VAULT.toLowerCase())).toEqual({ from: 'k-a', to: 'k-b' });
	});

	it('is null when the active vault is null', () => {
		expect(explainTarget(a, b, null)).toBeNull();
	});

	it('is null when either has no ref in the active vault', () => {
		const elsewhere = entity('elsewhere', [{ vaultID: OTHER_VAULT, id: 'k-c' }]);
		expect(explainTarget(a, elsewhere, VAULT)).toBeNull();
		expect(explainTarget(entity('bare', undefined), b, VAULT)).toBeNull();
	});

	it('is null unless both are entity hubs', () => {
		const withRefs = { ...tag, refs: [{ vaultID: VAULT, id: 'k-t' }] };
		expect(explainTarget(withRefs, b, VAULT)).toBeNull();
		expect(explainTarget(note(1), b, VAULT)).toBeNull();
	});
});

describe('copy', () => {
	it('truncates chip labels to 24 characters', () => {
		expect(chipLabel('Short')).toBe('Short');
		expect(chipLabel('x'.repeat(24))).toBe('x'.repeat(24));
		const long = chipLabel('A label that is much longer than the chip');
		expect(long).toHaveLength(24);
		expect(long.endsWith('…')).toBe(true);
	});

	it('builds the prefilled questions', () => {
		expect(askQuery(['A', 'B', 'C'])).toBe('What connects A, B, C?');
		expect(explainQuery('A', 'B')).toBe('How are "A" and "B" connected?');
	});

	it('names the first five in a prefilled question, then how many more', () => {
		const labels = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
		expect(askQuery(labels.slice(0, 5))).toBe('What connects A, B, C, D, E?');
		expect(askQuery(labels.slice(0, 6))).toBe('What connects A, B, C, D, E and 1 more?');
		expect(askQuery(labels)).toBe('What connects A, B, C, D, E and 3 more?');
	});
});

describe('withReasoning', () => {
	it('adds named memories that are on screen, uppercased, without their neighbours', () => {
		const base = {
			selected: new Set([item(3)]),
			hover: null,
			lit: new Set([item(3), 'tag:migration'])
		};
		const out = withReasoning(base, [item(2).toLowerCase(), 'not-on-screen'], visible.index);
		expect(out.lit).toEqual(new Set([item(3), 'tag:migration', item(2)]));
		expect(out.selected).toBe(base.selected);
	});

	it('lights only the named memories when nothing is selected or hovered', () => {
		const out = withReasoning(
			{ selected: new Set(), hover: null, lit: null },
			[item(2)],
			visible.index
		);
		expect(out.lit).toEqual(new Set([item(2)]));
	});

	it('leaves the highlight alone when no named memory is on screen', () => {
		const base = { selected: new Set<string>(), hover: null, lit: null };
		expect(withReasoning(base, ['missing'], visible.index)).toBe(base);
		expect(withReasoning(base, [], visible.index)).toBe(base);
	});
});
