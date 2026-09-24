import { friendlyLoadError } from '#lib/dashboard/format.js';
import type { ChatInboxItemDTO, ConversationDTO } from '#lib/chat/types.js';
import { session } from '#lib/stores/session.svelte.js';

class ConversationsListViewModel {
	items = $state<ChatInboxItemDTO[]>([]);
	isLoading = $state(false);
	error = $state<string | null>(null);

	get conversations(): ChatInboxItemDTO[] {
		return this.items;
	}

	/**
	 * `silent` leaves the rendered list alone while it refetches — a background
	 * revalidation must not put the sidebar into its loading state.
	 */
	async load({ silent = false }: { silent?: boolean } = {}): Promise<void> {
		if (!silent) this.isLoading = true;
		this.error = null;
		try {
			const response = await session.api.request<{ items: ChatInboxItemDTO[] }>('/v1/chat/inbox');
			this.items = response.items;
		} catch (err) {
			this.error = friendlyLoadError(err);
		} finally {
			this.isLoading = false;
		}
	}

	upsert(conversation: ConversationDTO): void {
		const idx = this.items.findIndex((c) => c.id === conversation.id);
		const item: ChatInboxItemDTO = {
			id: conversation.id,
			title: conversation.title,
			preview: '',
			messageCount: 0,
			lastMessageAt: conversation.updatedAt,
			sourceLabel: 'Lumina',
			pinned: false,
			archived: false
		};
		if (idx >= 0) {
			const next = [...this.items];
			next[idx] = { ...next[idx], ...item };
			this.items = next;
		} else {
			this.items = [item, ...this.items];
		}
	}

	async delete(id: string): Promise<void> {
		const previous = this.items;
		this.items = this.items.filter((item) => item.id !== id);
		try {
			await session.api.request<Record<string, never>>(`/v1/conversations/${id}`, {
				method: 'DELETE'
			});
		} catch (err) {
			this.items = previous;
			this.error = friendlyLoadError(err);
		}
	}
}

export const conversationsListVm = new ConversationsListViewModel();
