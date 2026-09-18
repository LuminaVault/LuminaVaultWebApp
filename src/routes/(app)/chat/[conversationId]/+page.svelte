<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import ChatComposer from '$lib/components/chat/ChatComposer.svelte';
	import ChatThread from '$lib/components/chat/ChatThread.svelte';
	import PreviewRail from '$lib/components/chat/PreviewRail.svelte';
	import { Button } from '$lib/components/ui/button';
	import { createChatViewModel, type ChatViewModel } from '$lib/chat/chat-view-model.svelte';
	import { conversationsListVm } from '$lib/chat/conversations-list.svelte';
	import { session } from '$lib/stores/session.svelte';
	import { Trash2 } from '@lucide/svelte';

	const conversationId = $derived(page.params.conversationId);

	let vm = $state<ChatViewModel | null>(null);
	let suggestions = $state<string[]>([]);

	function buildViewModel(id: string): ChatViewModel {
		return createChatViewModel({
			conversationId: id,
			onConversationCreated: async (createdId) => {
				await conversationsListVm.load();
				if (createdId !== id) {
					await goto(resolve(`/chat/${createdId}`), { replaceState: true });
				}
			}
		});
	}

	$effect(() => {
		const id = conversationId;
		if (!id) return;
		const instance = buildViewModel(id);
		vm = instance;
		void instance.loadConversation(id);
	});

	onMount(async () => {
		try {
			const response = await session.api.request<{ suggestions: string[] }>('/v1/me/suggestions');
			suggestions = response.suggestions ?? [];
		} catch {
			suggestions = [];
		}
	});

	function newChat() {
		vm?.reset();
		void goto(resolve('/chat'));
	}
</script>

{#if vm}
	<div class="flex min-h-0 flex-1">
		<div class="flex min-w-0 flex-1 flex-col">
			<div class="flex items-center justify-end gap-2 px-4 pt-2 md:px-6">
				<Button variant="ghost" size="sm" class="gap-1" onclick={newChat}>
					<Trash2 class="size-3.5" />
					New chat
				</Button>
			</div>

			<ChatThread {vm} {suggestions} />
			<ChatComposer {vm} />
		</div>

		<PreviewRail store={vm.preview} />
	</div>
{/if}
