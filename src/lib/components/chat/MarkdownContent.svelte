<script lang="ts">
	import { renderChatMarkdown } from '#lib/chat/markdown.js';
	import MarkdownFrame from './MarkdownFrame.svelte';

	let {
		source,
		finalized = true,
		class: className = ''
	}: { source: string; finalized?: boolean; class?: string } = $props();

	const html = $derived(renderChatMarkdown(source, { finalized }));
</script>

<MarkdownFrame {html} class={className} />
