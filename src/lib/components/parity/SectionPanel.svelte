<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		description,
		children
	}: {
		title: string;
		description?: string;
		children?: Snippet;
	} = $props();
</script>

<section class="flex flex-col gap-3">
	<div>
		<h2 class="text-base font-semibold">{title}</h2>
		{#if description}
			<p class="text-muted-foreground mt-1 text-sm">{description}</p>
		{/if}
	</div>
	{#if children}
		{@render children()}
	{/if}
</section>
