<script lang="ts">
	import type { Snippet } from 'svelte';
	import * as Card from '$lib/components/ui/card';
	import { cardErrorMessage, isCardLoading } from '$lib/dashboard/card-state';
	import type { CardState } from '$lib/dashboard/card-state';

	let {
		title,
		description,
		state,
		children
	}: {
		title: string;
		description?: string;
		state: CardState<unknown>;
		children: Snippet;
	} = $props();
</script>

<Card.Root
	class="border-border/80 bg-card/80 lv-vault-surface h-full backdrop-blur-sm transition-all hover:border-primary/30 hover:lv-glow-cyan"
>
	<Card.Header class="pb-2">
		<Card.Title class="text-base">{title}</Card.Title>
		{#if description}
			<Card.Description>{description}</Card.Description>
		{/if}
	</Card.Header>
	<Card.Content>
		{#if isCardLoading(state)}
			<div class="flex flex-col gap-2" aria-busy="true">
				<div class="bg-muted/60 h-4 w-2/3 animate-pulse rounded"></div>
				<div class="bg-muted/40 h-4 w-1/2 animate-pulse rounded"></div>
			</div>
		{:else if cardErrorMessage(state)}
			<p class="text-destructive text-sm" role="alert">{cardErrorMessage(state)}</p>
		{:else}
			{@render children()}
		{/if}
	</Card.Content>
</Card.Root>
