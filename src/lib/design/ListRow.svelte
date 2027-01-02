<script lang="ts">
	import type { HTMLButtonAttributes } from 'svelte/elements';

	type Props = Omit<HTMLButtonAttributes, 'class'> & {
		title: string;
		snippet?: string;
		meta?: string;
	};

	let { title, snippet, meta, type = 'button', ...rest }: Props = $props();
</script>

<button class="lv-ds-row" {type} {...rest}>
	<span class="lv-ds-row-title">{title}</span>
	{#if meta}
		<span class="lv-ds-meta">{meta}</span>
	{/if}
	{#if snippet}
		<span class="lv-ds-row-snippet">{snippet}</span>
	{/if}
</button>
