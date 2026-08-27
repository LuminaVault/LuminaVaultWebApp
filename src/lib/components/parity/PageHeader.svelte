<script lang="ts">
	// Declares a page's title and describes it. The title goes to the shell
	// header rather than being drawn again here — every page that used this was
	// rendering an `<h1>` directly beneath the shell's own.
	import { dev } from '$app/environment';
	import { page } from '$app/state';
	import type { Snippet } from 'svelte';
	import EndpointTag from './EndpointTag.svelte';
	import { setPageTitle } from '$lib/navigation/page-chrome.svelte';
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

	setPageTitle(() => title);

	// Parity-tracking aid, dev only. Looked up rather than passed in, so the
	// endpoint strings live in one module that a production build drops
	// entirely instead of 14 arrays that ship as props.
	const endpoints = $derived(dev ? (pageEndpoints[page.url.pathname] ?? []) : []);
</script>

<header class="border-border/70 flex flex-col gap-3 border-b pb-5">
	<div class="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
		{#if description}
			<p class="text-muted-foreground max-w-3xl text-sm leading-relaxed">{description}</p>
		{:else}
			<div></div>
		{/if}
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
