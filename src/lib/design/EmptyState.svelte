<script lang="ts">
	import Button from './Button.svelte';

	let {
		message,
		actionLabel,
		onAction
	}: {
		message: string;
		actionLabel?: string;
		onAction?: () => void;
	} = $props();
</script>

<div class="lv-ds-empty">
	<p>{message}</p>
	{#if actionLabel}
		<Button variant="secondary" onclick={onAction}>{actionLabel}</Button>
	{/if}
</div>
