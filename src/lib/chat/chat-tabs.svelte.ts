/**
 * Open conversations as tabs, each keeping its own live view model.
 *
 * The problem this solves is not the strip of tabs; it is what switching did
 * before. Every navigation between conversations built a fresh view model and
 * dropped the old one, so an escalated turn still running in conversation A
 * lost its follower — its trail, its streaming answer and its approval prompt
 * — the moment you glanced at conversation B. Keeping the view model per tab
 * means switching away and back finds the turn exactly where it was.
 *
 * Nothing here is persisted. Tabs are a working set for this session, and
 * conversations are vault-scoped, so a vault switch clears them rather than
 * offering another vault's threads.
 *
 * Generic over the small surface it needs, so the rules — eviction never
 * drops a busy tab, closing picks a sensible neighbour — are testable without
 * standing up a real chat view model and its session.
 */

export interface TabSession {
	readonly isStreaming: boolean;
	/** Stops anything the session still has in flight. */
	dispose(): void;
}

export interface ChatTab<T> {
	conversationId: string;
	vm: T;
	/** Monotonic, for least-recently-used eviction. */
	lastUsed: number;
}

export class ChatTabs<T extends TabSession> {
	tabs = $state<ChatTab<T>[]>([]);
	activeId = $state<string | null>(null);

	private vaultId: string | null = null;
	private clock = 0;

	constructor(readonly maxTabs = 8) {}

	/** Clears every tab when the vault changes. Conversations belong to one
	 *  vault; a tab from the previous one would open a thread that is not
	 *  there, or worse, one that is someone else's. */
	useVault(vaultId: string | null): void {
		if (vaultId === this.vaultId) return;
		const previous = this.vaultId;
		this.vaultId = vaultId;
		// The session resolves its vault after the first render, so the first
		// real id arrives as a change from `null`. That is the vault being
		// learned, not switched — clearing here threw away the tab the page
		// had just opened and reloaded its thread. Only a change from one
		// known vault to another is a switch.
		if (previous === null) return;
		for (const tab of this.tabs) tab.vm.dispose();
		this.tabs = [];
		this.activeId = null;
	}

	get(conversationId: string): T | null {
		return this.tabs.find((tab) => tab.conversationId === conversationId)?.vm ?? null;
	}

	/**
	 * Activates the tab for a conversation, creating it if needed.
	 *
	 * `created` tells the caller whether to load the thread. An existing tab
	 * must not be reloaded: that would replace a live turn with the persisted
	 * transcript, which is the bug this store exists to fix.
	 */
	open(conversationId: string, create: () => T): { vm: T; created: boolean } {
		const existing = this.tabs.find((tab) => tab.conversationId === conversationId);
		if (existing) {
			this.touch(existing);
			return { vm: existing.vm, created: false };
		}
		const vm = create();
		this.insert(conversationId, vm);
		return { vm, created: true };
	}

	/**
	 * Takes over a view model that was not a tab yet — the new-chat page's,
	 * at the moment it creates its conversation. Without this the navigation
	 * to `/chat/{id}` would build a second view model and reload, dropping the
	 * first turn while it was still streaming.
	 */
	adopt(conversationId: string, vm: T): void {
		if (this.get(conversationId)) return;
		this.insert(conversationId, vm);
	}

	/** Closes a tab and returns the conversation to show next, or `null`. */
	close(conversationId: string): string | null {
		const index = this.tabs.findIndex((tab) => tab.conversationId === conversationId);
		if (index === -1) return this.activeId;
		const [removed] = this.tabs.splice(index, 1);
		removed.vm.dispose();
		this.tabs = [...this.tabs];

		if (this.activeId !== conversationId) return this.activeId;
		// The neighbour to the right, else the left — what a browser does.
		const next = this.tabs[index] ?? this.tabs[index - 1] ?? null;
		this.activeId = next?.conversationId ?? null;
		return this.activeId;
	}

	private insert(conversationId: string, vm: T): void {
		const tab: ChatTab<T> = { conversationId, vm, lastUsed: ++this.clock };
		this.tabs = [...this.tabs, tab];
		this.activeId = conversationId;
		this.evict();
	}

	private touch(tab: ChatTab<T>): void {
		tab.lastUsed = ++this.clock;
		this.activeId = tab.conversationId;
	}

	/**
	 * Drops least-recently-used tabs past the cap — but never the active one
	 * and never one with a turn in flight. If every tab is busy the cap
	 * yields: losing someone's running turn to tidy a tab strip is the wrong
	 * trade.
	 */
	private evict(): void {
		while (this.tabs.length > this.maxTabs) {
			const candidate = this.tabs
				.filter((tab) => tab.conversationId !== this.activeId && !tab.vm.isStreaming)
				.sort((a, b) => a.lastUsed - b.lastUsed)[0];
			if (!candidate) return;
			candidate.vm.dispose();
			this.tabs = this.tabs.filter((tab) => tab !== candidate);
		}
	}
}
