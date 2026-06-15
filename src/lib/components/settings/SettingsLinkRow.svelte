<script lang="ts">
	import { ChevronRight } from '@lucide/svelte';

	let {
		href,
		title,
		description
	}: {
		href: string;
		title: string;
		description?: string;
	} = $props();
</script>

<a
	{href}
	class="border-border/70 bg-card/40 hover:border-primary/30 flex items-center gap-3 rounded-xl border px-4 py-3 transition-colors"
>
	<div class="min-w-0 flex-1">
		<p class="font-medium">{title}</p>
		{#if description}
			<p class="text-muted-foreground mt-0.5 text-sm">{description}</p>
		{/if}
	</div>
	<ChevronRight class="text-muted-foreground size-4 shrink-0" />
</a>
