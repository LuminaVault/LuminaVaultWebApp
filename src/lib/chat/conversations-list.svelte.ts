import { friendlyLoadError } from '$lib/dashboard/format';
import type { ConversationDTO } from '$lib/chat/types';
import { session } from '$lib/stores/session.svelte';

class ConversationsListViewModel {
	conversations = $state<ConversationDTO[]>([]);
	isLoading = $state(false);
	error = $state<string | null>(null);

	async load(): Promise<void> {
		this.isLoading = true;
		this.error = null;
		try {
			const response = await session.api.request<{ conversations: ConversationDTO[] }>(
				'/v1/conversations'
			);
			this.conversations = response.conversations;
		} catch (err) {
			this.error = friendlyLoadError(err);
		} finally {
			this.isLoading = false;
		}
	}

	upsert(conversation: ConversationDTO): void {
		const idx = this.conversations.findIndex((c) => c.id === conversation.id);
		if (idx >= 0) {
			const next = [...this.conversations];
			next[idx] = conversation;
			this.conversations = next;
		} else {
			this.conversations = [conversation, ...this.conversations];
		}
	}
}

export const conversationsListVm = new ConversationsListViewModel();
