<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { openChats } from '#lib/chat/open-chats.svelte.js';
	import { conversationsListVm } from '#lib/chat/conversations-list.svelte.js';
	import { X } from '@lucide/svelte';

	function titleFor(conversationId: string): string {
		const item = conversationsListVm.items.find((entry) => entry.id === conversationId);
		return item?.title?.trim() || 'Untitled chat';
	}

	const activeId = $derived(page.params.conversationId ?? null);

	function close(conversationId: string) {
		const wasActive = conversationId === activeId;
		const next = openChats.close(conversationId);
		// Closing a background tab stays put; closing the one on screen moves
		// to its neighbour, or to a new chat when it was the last.
		if (!wasActive) return;
		void goto(next ? resolve(`chat/${next}`) : resolve('chat'));
	}
</script>

<!--
	Only with two or more. One tab is the conversation already on screen, and
	a strip that repeats it is chrome with nothing to say.
-->
{#if openChats.tabs.length > 1}
	<nav aria-label="Open conversations" class="min-w-0 flex-1 overflow-x-auto">
		<ul class="flex items-center gap-1">
			{#each openChats.tabs as tab (tab.conversationId)}
				{@const current = tab.conversationId === activeId}
				<li
					class="group flex shrink-0 items-center rounded-md border text-xs {current
						? 'border-primary/50 bg-primary/10'
						: 'border-border/60 hover:bg-muted/40'}"
				>
					<a
						href={resolve(`chat/${tab.conversationId}`)}
						aria-current={current ? 'page' : undefined}
						class="flex max-w-44 items-center gap-1.5 py-1 pr-1 pl-2.5"
					>
						{#if tab.vm.isStreaming}
							<!-- The reason tabs exist: a turn still running in a
							     conversation you are not looking at. -->
							<span class="lv-status-lumen text-primary size-1.5 shrink-0" aria-hidden="true"
							></span>
							<span class="sr-only">Working:</span>
						{/if}
						<span class="truncate">{titleFor(tab.conversationId)}</span>
					</a>
					<button
						type="button"
						class="text-muted-foreground hover:text-foreground rounded p-1"
						aria-label="Close {titleFor(tab.conversationId)}"
						onclick={() => close(tab.conversationId)}
					>
						<X class="size-3" aria-hidden="true" />
					</button>
				</li>
			{/each}
		</ul>
	</nav>
{/if}
