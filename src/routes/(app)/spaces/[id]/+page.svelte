<script lang="ts">
	import { resolve } from '$app/paths';
	import { setPageTitle } from '#lib/navigation/page-chrome.svelte.js';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { formatRelativeTime } from '#lib/dashboard/format.js';
	import { parseSpaceColor, resolveSpaceIcon } from '#lib/spaces/icons.js';
	import { spacesVm, type SpaceDTO } from '#lib/spaces/spaces-view-model.svelte.js';

	let space = $state<SpaceDTO | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);

	const id = $derived(page.params.id);

	onMount(async () => {
		if (!id) {
			error = 'Missing space id.';
			loading = false;
			return;
		}
		try {
			space = await spacesVm.fetchOne(id);
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load space.';
		} finally {
			loading = false;
		}
	});

	const Icon = $derived(space ? resolveSpaceIcon(space.icon) : null);
	const accent = $derived(parseSpaceColor(space?.color) ?? 'var(--lv-primary)');

	setPageTitle(() => space?.name);
</script>

<div class="mx-auto flex w-full max-w-2xl flex-col gap-6">
	{#if loading}
		<p class="text-muted-foreground text-sm">Loading…</p>
	{:else if error || !space}
		<p class="text-destructive text-sm" role="alert">{error ?? 'Space not found.'}</p>
		<Button variant="outline" href={resolve('spaces')}>Back to spaces</Button>
	{:else}
		<header class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
			<div class="flex items-start gap-4">
				<div
					class="grid size-14 place-items-center rounded-xl"
					style={`background: color-mix(in srgb, ${accent} 18%, transparent)`}
				>
					{#if Icon}
						<Icon class="size-7" style={`color: ${accent}`} />
					{/if}
				</div>
				<div>
					<p class="text-muted-foreground font-mono text-sm">{space.slug}</p>
				</div>
			</div>

			<Button variant="outline" href={resolve(`spaces/${space.id}/edit`)}>Edit</Button>
		</header>

		<div class="border-border/80 bg-card/50 grid gap-4 rounded-2xl border p-6 text-sm">
			<div class="flex justify-between gap-4">
				<span class="text-muted-foreground">Notes</span>
				<span class="font-medium">{space.noteCount}</span>
			</div>
			{#if space.lastCompiledAt}
				<div class="flex justify-between gap-4">
					<span class="text-muted-foreground">Last compiled</span>
					<span>{formatRelativeTime(space.lastCompiledAt)}</span>
				</div>
			{/if}
			{#if space.category}
				<div class="flex justify-between gap-4">
					<span class="text-muted-foreground">Category</span>
					<span class="capitalize">{space.category}</span>
				</div>
			{/if}
		</div>

		<div class="flex flex-wrap gap-3">
			<Button href="{resolve('vault')}?space={encodeURIComponent(space.slug)}">Browse notes</Button>
			<Button variant="outline" href="{resolve('memories')}?space={encodeURIComponent(space.slug)}"
				>Memories</Button
			>
			<Button variant="ghost" href={resolve('spaces')}>← All spaces</Button>
		</div>
	{/if}
</div>
