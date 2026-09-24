<script lang="ts">
	// Identity of a listing: who made it, what it claims to do, what it looks
	// like. Everything above the fold that is not an action.
	import type { MarketplacePlugin } from '#lib/marketplace/types.js';
	import LockKeyhole from '@lucide/svelte/icons/lock-keyhole';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';

	let { plugin }: { plugin: MarketplacePlugin } = $props();
</script>

<header class="flex items-start gap-4">
	{#if plugin.iconURL}
		<img
			src={plugin.iconURL}
			alt=""
			class="size-16 rounded-2xl object-cover"
			width="64"
			height="64"
			loading="lazy"
			decoding="async"
		/>
	{:else}
		<div class="bg-primary/10 text-primary grid size-16 place-items-center rounded-2xl">
			<LockKeyhole class="size-7" aria-hidden="true" />
		</div>
	{/if}
	<div>
		<h2 class="lv-display text-3xl tracking-tight">{plugin.name}</h2>
		<p class="text-muted-foreground mt-2 text-sm">{plugin.summary}</p>
		<p class="mt-2 flex items-center gap-1.5 text-sm">
			{plugin.publisher.displayName}
			{#if plugin.publisher.verified}
				<ShieldCheck class="text-primary size-4" aria-label="Verified publisher" />
			{/if}
		</p>
	</div>
</header>

{#if plugin.screenshots.length}
	<div class="mt-7 flex snap-x gap-4 overflow-x-auto pb-2">
		{#each plugin.screenshots as screenshot, index (`${screenshot}-${index}`)}
			<img
				src={screenshot}
				alt={`${plugin.name} preview ${index + 1}`}
				class="border-border max-h-96 min-w-[80%] snap-center rounded-2xl border object-cover"
				width="1280"
				height="800"
				loading="lazy"
				decoding="async"
			/>
		{/each}
	</div>
{/if}

<section class="mt-8">
	<h3 class="font-semibold">About this extension</h3>
	<p class="text-muted-foreground mt-3 text-sm leading-7 whitespace-pre-line">
		{plugin.description}
	</p>
</section>
