<script lang="ts">
	// The shell every dashboard panel sits in.
	//
	// It was written the right way — on `ui/card`, with loading and error states
	// handled once — but only the never-shipped card components used it, while
	// the twelve panels that actually render hand-rolled
	// `<section class="lv-glass-card p-5">` with their own header, their own
	// "See all" link and their own skeleton. This is that shell adapted to what
	// the shipped panels need, so the correct implementation is the one in use.
	import type { Snippet } from 'svelte';
	import { resolveRoute } from '$lib/navigation/resolve-route';
	import type { Pathname } from '$app/types';
	import * as Card from '$lib/components/ui/card';

	let {
		title,
		/** Optional figure shown beside the title, e.g. a total count. */
		count = null,
		/** Renders a "See all" link when set. */
		href = null,
		linkLabel = 'See all',
		loading = false,
		error = null,
		/** Rows of skeleton to draw while loading, matched to the real content. */
		skeletonRows = 2,
		children
	}: {
		title: string;
		count?: number | string | null;
		href?: Pathname | null;
		linkLabel?: string;
		loading?: boolean;
		error?: string | null;
		skeletonRows?: number;
		children: Snippet;
	} = $props();
</script>

<Card.Root
	class="border-border/80 lv-glass-card hover:border-primary/30 h-full gap-0 border-0 py-0 transition-colors"
>
	<Card.Header class="flex-row items-center justify-between gap-2 px-5 pt-5 pb-3">
		<Card.Title class="lv-kicker">{title}</Card.Title>
		{#if count != null || href}
			<div class="flex items-center gap-2">
				{#if count != null}
					<span class="text-muted-foreground font-mono text-xs font-bold">{count}</span>
				{/if}
				{#if href}
					<a href={resolveRoute(href)} class="text-primary text-xs font-semibold hover:underline"
						>{linkLabel}</a
					>
				{/if}
			</div>
		{/if}
	</Card.Header>
	<Card.Content class="px-5 pb-5">
		{#if loading}
			<div class="flex flex-col gap-2" aria-busy="true">
				{#each { length: skeletonRows }, row (row)}
					<div class="bg-muted/40 h-9 animate-pulse rounded-lg"></div>
				{/each}
			</div>
		{:else if error}
			<p class="text-destructive text-sm" role="alert">{error}</p>
		{:else}
			{@render children()}
		{/if}
	</Card.Content>
</Card.Root>
