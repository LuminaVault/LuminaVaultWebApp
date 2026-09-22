<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { setupPrompt, type SetupPreset } from '$lib/settings/setup-prompts';
	import ChatComposer from '$lib/components/chat/ChatComposer.svelte';
	import ChatThread from '$lib/components/chat/ChatThread.svelte';
	import PreviewRail from '$lib/components/chat/PreviewRail.svelte';
	import { Button } from '$lib/components/ui/button';
	import { createChatViewModel } from '$lib/chat/chat-view-model.svelte';
	import { conversationsListVm } from '$lib/chat/conversations-list.svelte';
	import { openChats } from '$lib/chat/open-chats.svelte';
	import { session } from '$lib/stores/session.svelte';
	import { Trash2 } from '@lucide/svelte';

	const vm = createChatViewModel({
		onConversationCreated: async (id) => {
			// Hand this view model to the tabs before navigating. Otherwise
			// `/chat/{id}` builds a second one and reloads the thread, dropping
			// the first turn while it is still streaming.
			openChats.adopt(id, vm);
			await conversationsListVm.load();
			await goto(resolve(`/chat/${id}`), { replaceState: true });
		}
	});

	let suggestions = $state<string[]>([]);

	onMount(async () => {
		vm.checkLlmConfigBump();
		const params = page.url.searchParams;
		const explicit = params.get('prompt');
		const setup = params.get('setup') as SetupPreset | null;
		if (explicit) {
			vm.composer = explicit;
		} else if (setup) {
			vm.composer = setupPrompt(setup);
		}
		try {
			const response = await session.api.request<{ suggestions: string[] }>('/v1/me/suggestions');
			suggestions = response.suggestions ?? [];
		} catch {
			suggestions = [];
		}
	});

	function newChat() {
		vm.reset();
		void goto(resolve('/chat'));
	}
</script>

<div class="flex min-h-0 flex-1">
	<div class="flex min-w-0 flex-1 flex-col">
		<div class="flex items-center justify-end gap-2 px-4 pt-2 md:px-6">
			{#if vm.messages.length > 0}
				<Button variant="ghost" size="sm" class="gap-1" onclick={newChat}>
					<Trash2 class="size-3.5" />
					New chat
				</Button>
			{/if}
		</div>

		<ChatThread {vm} {suggestions} />
		<ChatComposer {vm} />
	</div>

	<PreviewRail store={vm.preview} />
</div>
