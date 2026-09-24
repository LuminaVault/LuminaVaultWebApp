<script lang="ts">
	import { onMount } from 'svelte';
	import { startRevalidation } from '#lib/api/revalidate.js';
	import ConversationList from '#lib/components/chat/ConversationList.svelte';
	import { Sheet, SheetContent, SheetHeader, SheetTitle } from '#lib/components/ui/sheet/index.js';
	import { conversationsListVm } from '#lib/chat/conversations-list.svelte.js';
	import { openChats } from '#lib/chat/open-chats.svelte.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { setChatShell } from '#lib/chat/chat-shell-context.js';

	let { children } = $props();
	let sheetOpen = $state(false);

	// The button that opens the sheet lives in each page's `MuseHeader`.
	setChatShell({ openConversations: () => (sheetOpen = true) });

	onMount(() => {
		void conversationsListVm.load();
	});

	/**
	 * A conversation started on the phone should appear in this sidebar without
	 * a reload. Silent, so the list never drops into its skeleton behind you.
	 */
	$effect(() => startRevalidation(() => conversationsListVm.load({ silent: true })).stop);

	// Conversations are vault-scoped; a switch must not leave the previous
	// vault's threads open as tabs.
	$effect(() => openChats.useVault(session.activeVaultId));
</script>

<!--
	Full-bleed Muse canvas. The app shell drops its own header and padding on
	chat routes, so this fills the column down to the dock.
-->
<div class="bg-muse-canvas text-muse-text flex h-dvh min-h-0 flex-col">
	<div class="flex min-h-0 flex-1 overflow-hidden">
		<aside class="border-border hidden w-72 shrink-0 border-r bg-black/10 md:block">
			<ConversationList />
		</aside>

		<div class="flex min-w-0 flex-1 flex-col">
			{@render children()}
		</div>
	</div>
</div>

<Sheet bind:open={sheetOpen}>
	<SheetContent side="left" class="w-80 p-0">
		<SheetHeader class="sr-only">
			<SheetTitle>Conversations</SheetTitle>
		</SheetHeader>
		<ConversationList onSelect={() => (sheetOpen = false)} />
	</SheetContent>
</Sheet>
