import { friendlyLoadError } from '#lib/dashboard/format.js';
import { session } from '#lib/stores/session.svelte.js';
import type { ChatPreferencesDTO, ChatPreferencesGetResponse } from '#lib/settings/types.js';

class ChatPreferencesViewModel {
	preferences = $state<ChatPreferencesDTO>({
		autoExpandThinking: true,
		sendOnReturn: false
	});
	isLoading = $state(false);
	isSaving = $state(false);
	error = $state<string | null>(null);

	async load(): Promise<void> {
		this.isLoading = true;
		this.error = null;
		try {
			const response =
				await session.api.request<ChatPreferencesGetResponse>('/v1/me/chat-preferences');
			this.preferences = response.preferences;
		} catch (err) {
			this.error = friendlyLoadError(err);
		} finally {
			this.isLoading = false;
		}
	}

	async set<K extends keyof ChatPreferencesDTO>(
		key: K,
		value: ChatPreferencesDTO[K]
	): Promise<void> {
		const next = { ...this.preferences, [key]: value };
		this.preferences = next;
		this.isSaving = true;
		this.error = null;
		try {
			const response = await session.api.request<ChatPreferencesGetResponse>(
				'/v1/me/chat-preferences',
				{
					method: 'PUT',
					body: { preferences: next }
				}
			);
			this.preferences = response.preferences;
		} catch (err) {
			this.error = friendlyLoadError(err);
		} finally {
			this.isSaving = false;
		}
	}
}

export function createChatPreferencesViewModel(): ChatPreferencesViewModel {
	return new ChatPreferencesViewModel();
}
