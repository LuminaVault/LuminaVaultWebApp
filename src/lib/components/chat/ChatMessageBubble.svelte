<script lang="ts">
	import { fly } from 'svelte/transition';
	import MarkdownContent from '$lib/components/chat/MarkdownContent.svelte';
	import type { ChatMessage } from '$lib/chat/types';
	import { slideInX } from '$lib/motion';

	let {
		message,
		pending = false,
		onFollowUp
	}: {
		message: Pick<ChatMessage, 'role' | 'content' | 'sources' | 'followUps'>;
		pending?: boolean;
		onFollowUp?: (text: string) => void;
	} = $props();

	const isUser = $derived(message.role === 'user');
</script>

<div class="flex w-full flex-col gap-2">
	<article class="flex w-full {isUser ? 'justify-end' : 'justify-start'}">
		<div
			transition:slideInX={{ x: isUser ? 22 : -22, delay: 20 }}
			class="max-w-[min(100%,42rem)] rounded-2xl px-4 py-3 text-sm leading-relaxed {isUser
				? 'bg-primary/15 border-primary/30 border text-foreground'
				: 'bg-card/80 border-border/70 border'}"
		>
			{#if isUser}
				<p class="whitespace-pre-wrap">{message.content}</p>
			{:else}
				<MarkdownContent source={message.content} finalized={!pending} />
			{/if}

			{#if message.sources && message.sources.length > 0}
				<div class="mt-3 flex flex-wrap gap-2">
					{#each message.sources as source, index (source.id)}
						<span
							class="border-primary/30 bg-primary/10 text-primary max-w-xs truncate rounded-full border px-2 py-0.5 text-xs"
							title={source.content}
						>
							{source.content.slice(0, 48)}{source.content.length > 48 ? '…' : ''}
						</span>
					{/each}
				</div>
			{/if}

			{#if pending}
				<span class="text-primary mt-2 inline-block animate-pulse">▍</span>
			{/if}
		</div>
	</article>

	{#if message.followUps && message.followUps.length > 0 && onFollowUp}
		<div class="flex flex-wrap gap-2 {isUser ? 'justify-end' : 'justify-start'}">
			{#each message.followUps as suggestion, i (suggestion)}
				<button
					type="button"
					transition:fly={{ delay: 80 + i * 35, y: 6, duration: 160 }}
					class="border-border hover:border-primary/40 hover:bg-primary/10 rounded-full border px-3 py-1 text-xs transition-colors"
					onclick={() => onFollowUp(suggestion)}
				>
					{suggestion}
				</button>
			{/each}
		</div>
	{/if}
</div>
