<script lang="ts">
	import MarkdownContent from '$lib/components/chat/MarkdownContent.svelte';
	import SourceChip from '$lib/components/chat/SourceChip.svelte';
	import SpeakButton from '$lib/components/chat/SpeakButton.svelte';
	import type { ChatMessage } from '$lib/chat/types';
	// `flyUp`, not `svelte/transition`'s `fly`: the built-in consults nothing,
	// and a JS transition has no stylesheet behind it to catch it.
	import { flyUp, slideInX } from '$lib/motion';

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

			{#if !isUser && !pending && message.content.trim().length > 0}
				<!--
					Only finished assistant answers: there is nothing to read out of a
					half-streamed reply, and reading the user's own words back to them
					is not a feature.
				-->
				<SpeakButton text={message.content} />
			{/if}

			{#if message.sources && message.sources.length > 0}
				<div class="mt-3 flex flex-wrap gap-2">
					{#each message.sources as source (source.citation?.chunkID ?? source.id)}
						<SourceChip {source} />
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
					transition:flyUp={{ delay: 80 + i * 35, y: 6, duration: 160 }}
					class="border-border hover:border-primary/40 hover:bg-primary/10 rounded-full border px-3 py-1 text-xs transition-colors"
					onclick={() => onFollowUp(suggestion)}
				>
					{suggestion}
				</button>
			{/each}
		</div>
	{/if}
</div>
