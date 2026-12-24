<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { marketplaceStore } from '#lib/marketplace/marketplace-store.svelte.js';
	import type { PluginCategory } from '#lib/marketplace/types.js';
	import { PackageOpen, Search, ShieldCheck, Star } from '@lucide/svelte';

	const categories: Array<{ value: PluginCategory | 'all'; label: string }> = [
		{ value: 'all', label: 'All' },
		{ value: 'skill', label: 'Skills' },
		{ value: 'connector', label: 'Connectors' },
		{ value: 'capture', label: 'Capture' },
		{ value: 'memory', label: 'Memory' },
		{ value: 'export', label: 'Export' }
	];

	onMount(() => void marketplaceStore.load());

	function search(event: SubmitEvent) {
		event.preventDefault();
		void marketplaceStore.load();
	}
</script>

<svelte:head><title>Marketplace - LuminaVault</title></svelte:head>

<div class="mx-auto flex w-full max-w-7xl flex-col gap-7 pb-12">
	<header class="grid items-end gap-6 lg:grid-cols-[1.3fr_0.7fr]">
		<div>
			<h2 class="lv-display max-w-2xl text-3xl tracking-tight">Add new ways to think and work</h2>
			<p class="text-muted-foreground mt-3 max-w-xl text-sm leading-6">
				Install reviewed skills, workflows, and sandboxed tools without handing plugins your account
				credentials.
			</p>
		</div>
		<div class="border-primary/25 bg-primary/5 rounded-2xl border p-4">
			<div class="flex items-start gap-3">
				<ShieldCheck class="text-primary mt-0.5 size-5 shrink-0" aria-hidden="true" />
				<div>
					<p class="text-sm font-medium">Permissions stay visible</p>
					<p class="text-muted-foreground mt-1 text-xs leading-5">
						Every install shows exactly what the extension can read, write, or contact.
					</p>
				</div>
			</div>
		</div>
	</header>

	<form class="flex flex-col gap-3 sm:flex-row" onsubmit={search}>
		<label class="sr-only" for="marketplace-query">Search marketplace</label>
		<div class="relative min-w-0 flex-1">
			<Search class="text-muted-foreground pointer-events-none absolute top-3 left-3 size-4" />
			<input
				id="marketplace-query"
				class="border-border bg-background focus:border-primary w-full rounded-xl border py-2.5 pr-4 pl-10 text-sm"
				bind:value={marketplaceStore.query}
				placeholder="Search by name or purpose"
			/>
		</div>
		<label class="sr-only" for="marketplace-category">Category</label>
		<select
			id="marketplace-category"
			class="border-border bg-background rounded-xl border px-3 py-2.5 text-sm"
			bind:value={marketplaceStore.category}
		>
			{#each categories as category (category.value)}
				<option value={category.value}>{category.label}</option>
			{/each}
		</select>
		<Button type="submit">Search</Button>
	</form>

	{#if marketplaceStore.loading}
		<div class="grid gap-4 md:grid-cols-2 xl:grid-cols-4" aria-label="Loading marketplace">
			{#each Array(8), index (index)}
				<div class="border-border bg-card/45 h-48 animate-pulse rounded-2xl border"></div>
			{/each}
		</div>
	{:else if marketplaceStore.error}
		<div class="border-destructive/40 bg-destructive/5 rounded-2xl border p-6" role="alert">
			<p class="text-destructive text-sm">{marketplaceStore.error}</p>
			<Button class="mt-4" variant="outline" onclick={() => void marketplaceStore.load()}
				>Try again</Button
			>
		</div>
	{:else if marketplaceStore.plugins.length === 0}
		<div class="border-border bg-card/45 rounded-2xl border p-10 text-center">
			<PackageOpen class="text-primary mx-auto size-8" aria-hidden="true" />
			<h2 class="mt-4 font-semibold">No extensions found</h2>
			<p class="text-muted-foreground mt-1 text-sm">Try a broader search or another category.</p>
		</div>
	{:else}
		<section aria-label="Marketplace results" class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
			{#each marketplaceStore.plugins as plugin (plugin.slug)}
				<a
					href={resolve(`marketplace/${plugin.slug}`)}
					class="border-border bg-card/55 hover:border-primary/55 active:scale-[0.99] group flex min-h-48 flex-col rounded-2xl border p-5 transition"
				>
					<div class="flex items-start justify-between gap-3">
						{#if plugin.iconURL}
							<img
								src={plugin.iconURL}
								alt=""
								class="size-11 rounded-xl object-cover"
								width="44"
								height="44"
								loading="lazy"
								decoding="async"
							/>
						{:else}
							<div class="bg-primary/10 text-primary grid size-11 place-items-center rounded-xl">
								<PackageOpen class="size-5" aria-hidden="true" />
							</div>
						{/if}
						{#if marketplaceStore.installsBySlug.has(plugin.slug)}
							<span class="bg-primary/10 text-primary rounded-lg px-2 py-1 text-xs">Installed</span>
						{/if}
					</div>
					<h2 class="mt-4 text-base font-semibold">{plugin.name}</h2>
					<p class="text-muted-foreground mt-1 line-clamp-2 text-sm leading-5">{plugin.summary}</p>
					<div
						class="text-muted-foreground mt-auto flex items-center justify-between gap-3 pt-5 text-xs"
					>
						<span class="flex items-center gap-1">
							{plugin.publisher.displayName}
							{#if plugin.publisher.verified}<ShieldCheck
									class="text-primary size-3.5"
									aria-label="Verified publisher"
								/>{/if}
						</span>
						<span class="flex items-center gap-1"
							><Star class="size-3.5" />{plugin.ratingAverage.toFixed(1)}</span
						>
					</div>
				</a>
			{/each}
		</section>
	{/if}

	<footer
		class="border-border flex flex-wrap items-center justify-between gap-3 border-t pt-5 text-sm"
	>
		<p class="text-muted-foreground">Build an extension for your team or the community.</p>

		<a class="text-primary hover:underline" href={resolve('marketplace/publisher')}
			>Publisher dashboard</a
		>
	</footer>
</div>
