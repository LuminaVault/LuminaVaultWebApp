<script lang="ts">
	import { page } from '$app/state';
	import { Button } from '$lib/components/ui/button';
	import { ScrollArea } from '$lib/components/ui/scroll-area';
	import { conversationsListVm } from '$lib/chat/conversations-list.svelte';
	import { formatRelativeTime } from '$lib/dashboard/format';
	import { MessageSquarePlus } from '@lucide/svelte';

	let { onSelect }: { onSelect?: () => void } = $props();

	function titleFor(conversation: { title?: string; updatedAt?: string }): string {
		return conversation.title?.trim() || 'Untitled chat';
	}
</script>

<div class="flex h-full flex-col">
	<div class="border-border flex items-center justify-between border-b px-3 py-3">
		<p class="text-sm font-medium">Conversations</p>
		<Button href="/chat" variant="ghost" size="icon-sm" aria-label="New chat">
			<MessageSquarePlus class="size-4" />
		</Button>
	</div>

	<ScrollArea class="flex-1">
		<div class="flex flex-col gap-1 p-2">
			{#if conversationsListVm.isLoading && conversationsListVm.conversations.length === 0}
				<p class="text-muted-foreground px-2 py-4 text-xs">Loading…</p>
			{:else if conversationsListVm.conversations.length === 0}
				<p class="text-muted-foreground px-2 py-4 text-xs">No conversations yet.</p>
			{:else}
				{#each conversationsListVm.conversations as conversation (conversation.id)}
					<a
						href="/chat/{conversation.id}"
						class="hover:bg-muted/60 block rounded-lg px-3 py-2 text-sm transition-colors {page.url.pathname ===
						`/chat/${conversation.id}`
							? 'bg-muted text-primary'
							: 'text-muted-foreground'}"
						onclick={() => onSelect?.()}
					>
						<p class="truncate font-medium">{titleFor(conversation)}</p>
						{#if conversation.updatedAt}
							<p class="text-muted-foreground mt-0.5 text-xs">
								{formatRelativeTime(conversation.updatedAt)}
							</p>
						{/if}
					</a>
				{/each}
			{/if}
		</div>
	</ScrollArea>
</div>
