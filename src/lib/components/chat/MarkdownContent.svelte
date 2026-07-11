<script lang="ts">
	import { renderChatMarkdown } from '$lib/chat/markdown';

	let {
		source,
		finalized = true,
		class: className = ''
	}: { source: string; finalized?: boolean; class?: string } = $props();

	const html = $derived(renderChatMarkdown(source, { finalized }));
</script>

<div class="prose prose-invert prose-sm max-w-none {className}">
	{@html html}
</div>

<style>
	:global(.prose pre) {
		background: rgb(0 0 0 / 0.35);
		border-radius: 0.5rem;
		padding: 0.75rem 1rem;
	}
	:global(.prose code) {
		color: var(--lv-primary);
	}
</style>
