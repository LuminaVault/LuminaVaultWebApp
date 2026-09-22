import { describe, expect, it } from 'vitest';
import { ChatTabs, type TabSession } from './chat-tabs.svelte';

class FakeSession implements TabSession {
	isStreaming = false;
	disposed = false;
	constructor(readonly name: string) {}
	dispose() {
		this.disposed = true;
	}
}

function tabs(max = 8) {
	const store = new ChatTabs<FakeSession>(max);
	store.useVault('v1');
	return store;
}

describe('ChatTabs', () => {
	// The bug this store exists to fix: switching away and back used to
	// rebuild the view model and lose a turn in flight.
	it('returns the same view model when a conversation is reopened', () => {
		const store = tabs();
		const first = store.open('a', () => new FakeSession('a1'));
		store.open('b', () => new FakeSession('b1'));
		const again = store.open('a', () => new FakeSession('a2'));

		expect(first.created).toBe(true);
		expect(again.created).toBe(false);
		expect(again.vm).toBe(first.vm);
		expect(store.activeId).toBe('a');
	});

	it('adopts the new-chat view model instead of building a second one', () => {
		const store = tabs();
		const vm = new FakeSession('new');
		store.adopt('created-id', vm);

		const opened = store.open('created-id', () => new FakeSession('should-not-be-built'));
		expect(opened.vm).toBe(vm);
		expect(opened.created).toBe(false);
	});

	it('closing the active tab moves to the right-hand neighbour, else the left', () => {
		const store = tabs();
		for (const id of ['a', 'b', 'c']) store.open(id, () => new FakeSession(id));
		store.open('b', () => new FakeSession('x'));

		expect(store.close('b')).toBe('c');
		expect(store.close('c')).toBe('a');
		expect(store.close('a')).toBeNull();
	});

	it('closing a background tab leaves the active one alone and disposes the closed one', () => {
		const store = tabs();
		const a = store.open('a', () => new FakeSession('a')).vm;
		store.open('b', () => new FakeSession('b'));

		expect(store.close('a')).toBe('b');
		expect(a.disposed).toBe(true);
	});

	it('evicts the least recently used idle tab past the cap', () => {
		const store = tabs(2);
		const a = store.open('a', () => new FakeSession('a')).vm;
		store.open('b', () => new FakeSession('b'));
		store.open('c', () => new FakeSession('c'));

		expect(store.tabs.map((t) => t.conversationId)).toEqual(['b', 'c']);
		expect(a.disposed).toBe(true);
	});

	// Tidying the strip must never cost a running turn.
	it('never evicts a tab with a turn in flight, even past the cap', () => {
		const store = tabs(1);
		const a = store.open('a', () => new FakeSession('a')).vm;
		a.isStreaming = true;
		store.open('b', () => new FakeSession('b'));

		expect(store.tabs.map((t) => t.conversationId)).toEqual(['a', 'b']);
		expect(a.disposed).toBe(false);
	});

	it('never evicts the tab being opened', () => {
		const store = tabs(1);
		store.open('a', () => new FakeSession('a'));
		store.open('b', () => new FakeSession('b'));
		expect(store.activeId).toBe('b');
		expect(store.get('b')).not.toBeNull();
	});

	// Conversations are vault-scoped.
	it('a vault switch clears and disposes every tab', () => {
		const store = tabs();
		const a = store.open('a', () => new FakeSession('a')).vm;
		store.useVault('v2');

		expect(store.tabs).toHaveLength(0);
		expect(store.activeId).toBeNull();
		expect(a.disposed).toBe(true);
	});

	// Found by the e2e suite: the session learns its vault after the first
	// render, and treating that as a switch cleared the tab just opened.
	it('learning the vault for the first time is not a switch', () => {
		const store = new ChatTabs<FakeSession>();
		store.useVault(null);
		const a = store.open('a', () => new FakeSession('a')).vm;
		store.useVault('v1');

		expect(store.get('a')).toBe(a);
		expect(a.disposed).toBe(false);
	});

	it('re-announcing the same vault keeps the tabs', () => {
		const store = tabs();
		store.open('a', () => new FakeSession('a'));
		store.useVault('v1');
		expect(store.tabs).toHaveLength(1);
	});
});
