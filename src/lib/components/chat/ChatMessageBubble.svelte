<script lang="ts">
	import MarkdownContent from '#lib/components/chat/MarkdownContent.svelte';
	import SourceChip from '#lib/components/chat/SourceChip.svelte';
	import SpeakButton from '#lib/components/chat/SpeakButton.svelte';
	import type { ChatMessage } from '#lib/chat/types.js';
	import { proactiveCaption } from '#lib/chat/proactive.js';
	import { SHIPPED } from '#lib/shipped-features.js';
	// `flyUp`, not `svelte/transition`'s `fly`: the built-in consults nothing,
	// and a JS transition has no stylesheet behind it to catch it.
	import { flyUp, slideInX } from '#lib/motion.js';

	let {
		message,
		pending = false,
		onFollowUp
	}: {
		message: Pick<ChatMessage, 'role' | 'content' | 'sources' | 'followUps'> &
			Partial<Pick<ChatMessage, 'origin' | 'sourceLabel' | 'createdAt'>>;
		pending?: boolean;
		onFollowUp?: (text: string) => void;
	} = $props();

	const isUser = $derived(message.role === 'user');
	/** "Briefing · 07:00" / "Standing task" / "From …" on a proactive message. */
	const caption = $derived(isUser ? null : proactiveCaption(message));
</script>

<div class="flex w-full flex-col gap-2">
	{#if caption}
		<!-- Same bubble as a reply; only this line says Hermie spoke unasked. -->
		<p
			class="text-muse-text-secondary -mb-1 px-1 text-[11px] font-semibold tracking-[0.08em] uppercase"
			data-testid="proactive-caption"
		>
			{caption}
		</p>
	{/if}
	<!--
		Muse bubbles: filled, radius 24, no avatar and no name label — the header
		already says who is talking. The agent gets nearly the full width because
		its answers carry markdown, lists and source chips; the user's own words
		stay a bubble. The slide-in is `slideInX`, which stands still under
		reduced motion.
	-->
	<article class="flex w-full {isUser ? 'justify-end' : 'justify-start'}">
		<div
			transition:slideInX={{ x: isUser ? 22 : -22, delay: 20 }}
			class="rounded-3xl px-4 py-3 text-[15px] leading-normal {isUser
				? 'bg-muse-user-bubble text-muse-user-text max-w-[85%]'
				: 'muse-agent-bubble bg-muse-agent-bubble text-muse-text max-w-[94%]'}"
		>
			{#if isUser}
				<p class="whitespace-pre-wrap">{message.content}</p>
			{:else}
				<MarkdownContent source={message.content} finalized={!pending} />
			{/if}

			{#if SHIPPED.readAloud && !isUser && !pending && message.content.trim().length > 0}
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
				<span class="text-primary mt-2 inline-block motion-safe:animate-pulse">▍</span>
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

<style>
	/* Light mode only: gray-100 on the near-white canvas needs an edge. */
	.muse-agent-bubble {
		box-shadow: inset 0 0 0 1px var(--muse-agent-bubble-stroke);
	}
</style>
