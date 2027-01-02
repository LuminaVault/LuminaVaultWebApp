<script lang="ts">
	import type { Snippet } from 'svelte';
	import { trapFocus } from './focus-trap.js';

	let {
		open = $bindable(false),
		label,
		trigger,
		children
	}: {
		open?: boolean;
		label: string;
		trigger?: Snippet;
		children?: Snippet;
	} = $props();
</script>

<div class="lv-ds-pop-host">
	{@render trigger?.()}
	{#if open}
		<div
			class="lv-ds-popover"
			role="dialog"
			tabindex="-1"
			aria-modal="true"
			aria-label={label}
			use:trapFocus={{ onEscape: () => (open = false) }}
		>
			<div class="lv-ds-popover-body" style="cursor: default">{@render children?.()}</div>
		</div>
	{/if}
</div>
