<script lang="ts">
	import { marked } from 'marked';

	let { source, class: className = '' }: { source: string; class?: string } = $props();

	marked.setOptions({ gfm: true, breaks: true });

	const html = $derived(marked.parse(source, { async: false }) as string);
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
