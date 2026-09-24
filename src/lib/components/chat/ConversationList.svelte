<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/ui/button/index.js';
	import { ScrollArea } from '#lib/components/ui/scroll-area/index.js';
	import { conversationsListVm } from '#lib/chat/conversations-list.svelte.js';
	import { formatRelativeTime } from '#lib/dashboard/format.js';
	import UnreadBadge from '#lib/components/shell/UnreadBadge.svelte';
	import { chatUnread } from '#lib/shell/status.svelte.js';
	import { MessageSquarePlus, Trash2 } from '@lucide/svelte';

	let { onSelect }: { onSelect?: () => void } = $props();

	function titleFor(conversation: { title?: string }): string {
		return conversation.title?.trim() || 'Untitled chat';
	}

	function deleteConversation(event: MouseEvent, id: string): void {
		event.preventDefault();
		event.stopPropagation();
		void conversationsListVm.delete(id);
	}
</script>

<div class="flex h-full flex-col">
	<div class="border-border flex items-center justify-between border-b px-3 py-3">
		<p class="text-sm font-medium">Conversations</p>

		<Button href={resolve('chat')} variant="ghost" size="icon-sm" aria-label="New chat"
			><MessageSquarePlus class="size-4" /></Button
		>
	</div>

	<ScrollArea class="flex-1">
		<div class="flex flex-col gap-1 p-2">
			{#if conversationsListVm.isLoading && conversationsListVm.conversations.length === 0}
				<p class="text-muted-foreground px-2 py-4 text-xs">Loading…</p>
			{:else if conversationsListVm.error}
				<p class="text-destructive px-2 py-4 text-xs">{conversationsListVm.error}</p>
			{:else if conversationsListVm.conversations.length === 0}
				<p class="text-muted-foreground px-2 py-4 text-xs">No conversations yet.</p>
			{:else}
				{#each conversationsListVm.conversations as conversation (conversation.id)}
					{@const unread = chatUnread.countFor(conversation.id)}
					<div
						class="group hover:bg-muted/60 flex items-start gap-2 rounded-lg px-3 py-2 text-sm transition-colors {page
							.url.pathname === `/chat/${conversation.id}`
							? 'bg-muted text-primary'
							: 'text-muted-foreground'}"
					>
						<a
							href={resolve(`chat/${conversation.id}`)}
							class="min-w-0 flex-1"
							onclick={() => onSelect?.()}
						>
							<div class="flex items-center justify-between gap-2">
								<p class="truncate font-medium {unread > 0 ? 'text-foreground' : ''}">
									{titleFor(conversation)}
								</p>
								<p class="flex shrink-0 items-center gap-1.5 text-[0.68rem]">
									<span class="text-muted-foreground"
										>{formatRelativeTime(conversation.lastMessageAt)}</span
									>
									<UnreadBadge count={unread} />
								</p>
							</div>
							{#if conversation.preview}
								<p class="mt-1 line-clamp-2 text-xs">{conversation.preview}</p>
							{/if}
							<p class="text-muted-foreground mt-1 flex items-center gap-2 text-[0.68rem]">
								<span>{conversation.sourceLabel ?? 'Lumina'}</span>
								<span>{conversation.messageCount} messages</span>
							</p>
						</a>
						<button
							type="button"
							class="text-muted-foreground hover:text-destructive rounded-md p-1 opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
							aria-label="Delete conversation"
							onclick={(event) => deleteConversation(event, conversation.id)}
						>
							<Trash2 class="size-3.5" />
						</button>
					</div>
				{/each}
			{/if}
		</div>
	</ScrollArea>
</div>
