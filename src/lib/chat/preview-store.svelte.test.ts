import { beforeEach, describe, expect, it } from 'vitest';
import { PreviewStore } from './preview-store.svelte';
import type { PreviewTarget } from './preview-target';

const artifact: PreviewTarget = { kind: 'artifact', id: 'a1' };
const file: PreviewTarget = { kind: 'vaultFile', path: 'notes/plan.md' };

describe('PreviewStore', () => {
	beforeEach(() => {
		try {
			localStorage.clear();
		} catch {
			/* private windows */
		}
	});

	// The load-bearing test. The desktop design contract says a tool
	// producing something must not open a pane or move focus; this is that
	// rule made checkable. If this ever fails, the rail has started stealing
	// the reader's place in the transcript mid-answer.
	it('registering a candidate never opens the rail', () => {
		const store = new PreviewStore();
		expect(store.isOpen).toBe(false);

		store.registerCandidate(artifact);
		store.registerCandidate(file);

		expect(store.isOpen).toBe(false);
		expect(store.target).toBeNull();
		expect(store.candidates).toHaveLength(2);
	});

	it('only open() shows the rail', () => {
		const store = new PreviewStore();
		store.open(artifact);
		expect(store.isOpen).toBe(true);
		expect(store.target).toEqual(artifact);
	});

	it('offers newest candidates first and ignores duplicates', () => {
		const store = new PreviewStore();
		store.registerCandidate(artifact);
		store.registerCandidate(file);
		store.registerCandidate({ ...artifact });

		expect(store.candidates).toHaveLength(2);
		expect(store.candidates[0]).toEqual(file);
	});

	it('caps candidates so a long run cannot grow them without bound', () => {
		const store = new PreviewStore();
		for (let i = 0; i < 100; i += 1) {
			store.registerCandidate({ kind: 'toolOutput', runID: 'r', seq: i });
		}
		expect(store.candidates.length).toBeLessThanOrEqual(24);
	});

	it('opens from a deep link and reports whether it could', () => {
		const store = new PreviewStore();
		expect(store.openAddress('lv://vault/notes/plan.md')).toBe(true);
		expect(store.target).toEqual(file);
	});

	it('ignores an absent or unparseable deep link instead of erroring', () => {
		const store = new PreviewStore();
		expect(store.openAddress(null)).toBe(false);
		expect(store.openAddress('')).toBe(false);
		expect(store.openAddress('javascript:alert(1)')).toBe(false);
		expect(store.isOpen).toBe(false);
	});

	it('exposes the current target as a shareable address', () => {
		const store = new PreviewStore();
		expect(store.address).toBeNull();
		store.open(file);
		expect(store.address).toBe('lv://vault/notes/plan.md');
	});

	it('toggle does nothing when there is nothing to show', () => {
		const store = new PreviewStore();
		store.toggle();
		expect(store.isOpen).toBe(false);
	});

	it('toggle closes and reopens the same target', () => {
		const store = new PreviewStore();
		store.open(file);
		store.toggle();
		expect(store.isOpen).toBe(false);
		store.toggle();
		expect(store.isOpen).toBe(true);
		expect(store.target).toEqual(file);
	});

	it('clears candidates and target when the conversation changes', () => {
		// Candidates belong to the conversation that produced them; carrying
		// them over would offer a preview of someone else's turn.
		const store = new PreviewStore();
		store.registerCandidate(artifact);
		store.open(file);
		store.reset();
		expect(store.candidates).toHaveLength(0);
		expect(store.target).toBeNull();
	});

	it('remembers the chosen width across instances', () => {
		const first = new PreviewStore();
		first.setWidth('wide');
		expect(new PreviewStore().width).toBe('wide');
	});

	it('restores the open preference but not a stale target', () => {
		// Reopening onto whatever was last shown, possibly from another
		// conversation, is worse than opening empty.
		const first = new PreviewStore();
		first.open(file);

		const second = new PreviewStore();
		expect(second.isOpen).toBe(true);
		expect(second.target).toBeNull();
	});

	it('ignores a corrupt stored width', () => {
		localStorage.setItem('lv.chat.preview.width', 'enormous');
		expect(new PreviewStore().width).toBe('medium');
	});
});
