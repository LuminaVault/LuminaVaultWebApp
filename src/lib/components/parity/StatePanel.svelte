<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';

	let {
		loading = false,
		error = null,
		empty = false,
		emptyTitle = 'Nothing here yet',
		emptyDescription = 'This endpoint returned no rows.',
		onRetry,
		children
	}: {
		loading?: boolean;
		error?: string | null;
		empty?: boolean;
		emptyTitle?: string;
		emptyDescription?: string;
		onRetry?: () => void;
		children?: Snippet;
	} = $props();
</script>

{#if loading}
	<div class="border-border/70 bg-card/50 rounded-lg border p-6 text-sm text-muted-foreground">
		Loading…
	</div>
{:else if error}
	<div class="border-destructive/40 bg-destructive/10 rounded-lg border p-6">
		<p class="text-sm font-medium text-destructive" role="alert">{error}</p>
		{#if onRetry}
			<Button class="mt-4" variant="outline" size="sm" onclick={onRetry}>Retry</Button>
		{/if}
	</div>
{:else if empty}
	<div class="border-border/70 bg-card/40 rounded-lg border p-6">
		<p class="text-sm font-medium">{emptyTitle}</p>
		<p class="text-muted-foreground mt-1 text-sm">{emptyDescription}</p>
	</div>
{:else if children}
	{@render children()}
{/if}
