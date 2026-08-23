<script lang="ts">
	import { dev } from '$app/environment';
	import type { Snippet } from 'svelte';
	import EndpointTag from './EndpointTag.svelte';

	let {
		title,
		description,
		endpoints = [],
		children
	}: {
		title: string;
		description?: string;
		/// Parity-tracking aid: the REST routes this page reads. Rendered in dev
		/// only — these are internal API paths, not something a user should see.
		endpoints?: string[];
		children?: Snippet;
	} = $props();
</script>

<header class="flex flex-col gap-3 border-b border-border/70 pb-5">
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
	{#if dev && endpoints.length > 0}
		<div class="flex flex-wrap gap-2">
			{#each endpoints as endpoint (endpoint)}
				<EndpointTag path={endpoint} />
			{/each}
		</div>
	{/if}
</header>
