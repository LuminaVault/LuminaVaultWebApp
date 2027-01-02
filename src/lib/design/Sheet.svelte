<script lang="ts">
	import type { Snippet } from 'svelte';
	import { trapFocus } from './focus-trap.js';

	let {
		open = $bindable(false),
		title,
		children
	}: {
		open?: boolean;
		title: string;
		children?: Snippet;
	} = $props();

	const titleId = $props.id();
</script>

{#if open}
	<div class="lv-ds-layer lv-ds-layer-sheet">
		<button
			type="button"
			class="lv-ds-backdrop"
			aria-label="Dismiss"
			tabindex="-1"
			onclick={() => (open = false)}
		></button>
		<div
			class="lv-ds-panel lv-ds-panel-sheet"
			role="dialog"
			tabindex="-1"
			aria-modal="true"
			aria-labelledby={titleId}
			use:trapFocus={{ onEscape: () => (open = false) }}
		>
			<h2 class="lv-ds-panel-title" id={titleId}>{title}</h2>
			{@render children?.()}
		</div>
	</div>
{/if}
