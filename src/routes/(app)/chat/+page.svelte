<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { setupPrompt, type SetupPreset } from '#lib/settings/setup-prompts.js';
	import ChatComposer from '#lib/components/chat/ChatComposer.svelte';
	import ChatThread from '#lib/components/chat/ChatThread.svelte';
	import PreviewRail from '#lib/components/chat/PreviewRail.svelte';
	import MuseHeader from '#lib/components/chat/MuseHeader.svelte';
	import { getChatShell } from '#lib/chat/chat-shell-context.js';
	import { createChatViewModel } from '#lib/chat/chat-view-model.svelte.js';
	import { conversationsListVm } from '#lib/chat/conversations-list.svelte.js';
	import { openChats } from '#lib/chat/open-chats.svelte.js';
	import { session } from '#lib/stores/session.svelte.js';

	const shell = getChatShell();

	const vm = createChatViewModel({
		onConversationCreated: async (id) => {
			// Hand this view model to the tabs before navigating. Otherwise
			// `/chat/{id}` builds a second one and reloads the thread, dropping
			// the first turn while it is still streaming.
			openChats.adopt(id, vm);
			await conversationsListVm.load();
			await goto(resolve(`chat/${id}`), { replace: true });
		}
	});
	// A page the assistant was asked to open ("open the Health space").
	vm.onOpenPath = (path) => void goto(resolve(path));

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
		void goto(resolve('chat'));
	}
</script>

<div class="flex min-h-0 flex-1">
	<div class="flex min-w-0 flex-1 flex-col">
		<div class="relative flex min-h-0 flex-1 flex-col">
			<MuseHeader
				state={vm.muse.state}
				status={vm.muse.status}
				onOpenConversations={shell.openConversations}
				onNewChat={newChat}
			/>
			<ChatThread {vm} {suggestions} />
		</div>
		<ChatComposer {vm} />
	</div>

	<PreviewRail store={vm.preview} />
</div>
