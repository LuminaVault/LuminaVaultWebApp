<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount, untrack } from 'svelte';
	import ChatComposer from '#lib/components/chat/ChatComposer.svelte';
	import ChatThread from '#lib/components/chat/ChatThread.svelte';
	import PreviewRail from '#lib/components/chat/PreviewRail.svelte';
	import MuseHeader from '#lib/components/chat/MuseHeader.svelte';
	import { getChatShell } from '#lib/chat/chat-shell-context.js';
	import { createChatViewModel, type ChatViewModel } from '#lib/chat/chat-view-model.svelte.js';
	import { conversationsListVm } from '#lib/chat/conversations-list.svelte.js';
	import { openChats } from '#lib/chat/open-chats.svelte.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { chatUnread } from '#lib/shell/status.svelte.js';
	import { laterOf, latestMessageAt } from '#lib/chat/unread.js';

	const shell = getChatShell();

	const conversationId = $derived(page.params.conversationId);

	let vm = $state<ChatViewModel | null>(null);
	let suggestions = $state<string[]>([]);

	function buildViewModel(id: string): ChatViewModel {
		const built = createChatViewModel({
			conversationId: id,
			onConversationCreated: async (createdId) => {
				await conversationsListVm.load();
				if (createdId !== id) {
					await goto(resolve(`chat/${createdId}`), { replace: true });
				}
			}
		});
		// A page the assistant was asked to open ("open the Health space").
		built.onOpenPath = (path) => void goto(resolve(path));
		return built;
	}

	// One view model per open conversation, kept by `openChats`, so switching
	// away and back finds a turn in flight exactly where it was. Only a newly
	// opened tab loads its thread: reloading an existing one would replace a
	// live turn with the persisted transcript.
	$effect(() => {
		const id = conversationId;
		if (!id) return;
		// Untracked: `open` reads the tab list, and without this the effect
		// re-ran whenever a tab closed — including the one on screen, while
		// the URL still named it, which re-opened the tab just closed.
		const { vm: instance, created } = untrack(() => openChats.open(id, () => buildViewModel(id)));
		vm = instance;
		if (created) void instance.loadConversation(id);
	});

	/**
	 * Opening a thread reads it: the Chat badge clears, and the watermark moves
	 * to the newest thing this view knows about — the loaded transcript or the
	 * inbox row, whichever is later. Re-run as either changes, so a reply sent
	 * here or a poll landing while the thread is open keeps it read.
	 */
	$effect(() => {
		const id = conversationId;
		if (!id) return;
		chatUnread.view(id);
		return () => chatUnread.view(null);
	});

	$effect(() => {
		const id = conversationId;
		const current = vm;
		if (!id || !current || current.isLoading) return;
		const messages = current.messages;
		const row = conversationsListVm.items.find((item) => item.id === id);
		const seen = laterOf(latestMessageAt(messages), row?.lastMessageAt ?? null);
		const proactive = messages.some((message) => message.origin === 'proactive');
		untrack(() => chatUnread.markSeen(id, seen, { proactive }));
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
		void goto(resolve('chat'));
	}
</script>

{#if vm}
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
{/if}
