<script lang="ts">
	import type { Snippet } from 'svelte';

	let { title, action }: { title: string; action?: Snippet } = $props();
</script>

<div class="lv-ds-section-head">
	<h2 class="lv-ds-section-label">{title}</h2>
	{#if action}
		{@render action()}
	{/if}
</div>
