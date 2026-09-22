<script lang="ts">
	import { onMount } from 'svelte';
	import { startRevalidation } from '$lib/api/revalidate';
	import ConversationList from '$lib/components/chat/ConversationList.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Sheet, SheetContent, SheetHeader, SheetTitle } from '$lib/components/ui/sheet';
	import { conversationsListVm } from '$lib/chat/conversations-list.svelte';
	import { openChats } from '$lib/chat/open-chats.svelte';
	import { session } from '$lib/stores/session.svelte';
	import ChatTabStrip from '$lib/components/chat/ChatTabStrip.svelte';
	import { Menu } from '@lucide/svelte';

	let { children } = $props();
	let sheetOpen = $state(false);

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

<div class="-mx-4 -mb-6 flex min-h-[calc(100dvh-5.5rem)] flex-col md:-mx-6">
	<div class="flex min-h-0 flex-1 overflow-hidden">
		<aside class="border-border hidden w-72 shrink-0 border-r bg-black/10 md:block">
			<ConversationList />
		</aside>

		<div class="flex min-w-0 flex-1 flex-col">
			<div class="border-border flex items-center gap-2 border-b px-4 py-2 md:px-6">
				<Button
					variant="outline"
					size="icon-sm"
					class="md:hidden"
					aria-label="Open conversations"
					onclick={() => (sheetOpen = true)}
				>
					<Menu class="size-4" />
				</Button>
				<p class="shrink-0 text-sm font-medium">Think</p>
				<ChatTabStrip />
			</div>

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
