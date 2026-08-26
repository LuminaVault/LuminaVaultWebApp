<script lang="ts">
	import { dev } from '$app/environment';
	import { page } from '$app/state';
	import type { Snippet } from 'svelte';
	import EndpointTag from './EndpointTag.svelte';
	import { pageEndpoints } from '$lib/parity/page-endpoints';

	let {
		title,
		description,
		children
	}: {
		title: string;
		description?: string;
		children?: Snippet;
	} = $props();

	// Parity-tracking aid, dev only. Looked up rather than passed in, so the
	// endpoint strings live in one module that a production build drops
	// entirely instead of 14 arrays that ship as props.
	const endpoints = $derived(dev ? (pageEndpoints[page.url.pathname] ?? []) : []);
</script>

<header class="border-border/70 flex flex-col gap-3 border-b pb-5">
	<div class="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
		<div class="min-w-0">
			<h1 class="text-2xl font-semibold tracking-tight">{title}</h1>
			{#if description}
				<p class="text-muted-foreground mt-1 max-w-3xl text-sm leading-relaxed">{description}</p>
			{/if}
		</div>
		{#if children}
			<div class="flex shrink-0 flex-wrap items-center gap-2">
				{@render children()}
			</div>
		{/if}
	</div>
	{#if endpoints.length > 0}
		<div class="flex flex-wrap gap-2">
			{#each endpoints as endpoint (endpoint)}
				<EndpointTag path={endpoint} />
			{/each}
		</div>
	{/if}
</header>
