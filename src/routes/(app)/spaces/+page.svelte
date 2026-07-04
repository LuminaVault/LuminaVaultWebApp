<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { fly } from 'svelte/transition';
	import SpaceCard from '$lib/components/spaces/SpaceCard.svelte';
	import { Button } from '$lib/components/ui/button';
	import {
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle
	} from '$lib/components/ui/dialog';
	import { Input } from '$lib/components/ui/input';
	import { ALL_CATEGORIES_SLUG, DELETE_SPACE_MESSAGE } from '$lib/spaces/constants';
	import { spacesVm, type SpaceDTO } from '$lib/spaces/spaces-view-model.svelte';
	import { createStagger, flyUp } from '$lib/motion';
	import { Plus, Search } from '@lucide/svelte';

	let deleteTarget = $state<SpaceDTO | null>(null);
	let deleteOpen = $state(false);
	let deleting = $state(false);

	onMount(() => {
		void spacesVm.load();
	});

	function openDelete(space: SpaceDTO) {
		deleteTarget = space;
		deleteOpen = true;
	}

	async function confirmDelete() {
		if (!deleteTarget) return;
		deleting = true;
		try {
			await spacesVm.delete(deleteTarget.id);
			deleteOpen = false;
			deleteTarget = null;
		} catch {
			// error surfaced on vm.error
		} finally {
			deleting = false;
		}
	}
</script>

<div class="mx-auto flex max-w-6xl flex-col gap-6">
	<header class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
		<div>
			<h1 class="text-2xl font-semibold tracking-tight">Spaces</h1>
			<p class="text-muted-foreground mt-1 text-sm">
				Organise notes into folders — search and filter by category.
			</p>
		</div>
		<Button href="/spaces/new" class="gap-2">
			<Plus class="size-4" />
			New space
		</Button>
	</header>

	<div class="flex flex-col gap-3 sm:flex-row sm:items-center">
		<div class="relative flex-1">
			<Search class="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
			<Input
				class="pl-9"
				placeholder="Search spaces…"
				bind:value={spacesVm.searchQuery}
				autocomplete="off"
			/>
		</div>
	</div>

	{#if spacesVm.categories.length > 1}
		<div class="flex flex-wrap gap-2">
			{#each spacesVm.categories as category (category)}
				<button
					type="button"
					class="rounded-full border px-3 py-1 text-xs capitalize transition-colors {spacesVm.selectedCategory ===
					category
						? 'border-primary bg-primary/10 text-primary'
						: 'border-border text-muted-foreground hover:border-primary/40'}"
					onclick={() => {
						spacesVm.selectedCategory = category;
					}}
				>
					{category === ALL_CATEGORIES_SLUG ? 'All' : category}
				</button>
			{/each}
		</div>
	{/if}

	{#if spacesVm.error}
		<p class="text-destructive text-sm" role="alert">{spacesVm.error}</p>
	{/if}

	{#if spacesVm.isLoading && spacesVm.spaces.length === 0}
		<p class="text-muted-foreground text-sm">Loading spaces…</p>
	{:else if spacesVm.visibleSpaces.length === 0}
		<div class="border-border/60 rounded-2xl border border-dashed p-10 text-center">
			<p class="text-muted-foreground text-sm">
				{spacesVm.spaces.length === 0
					? 'No spaces yet. Create one to get started.'
					: 'No spaces match your search or filter.'}
			</p>
			{#if spacesVm.spaces.length === 0}
				<Button href="/spaces/new" class="mt-4">Create space</Button>
			{/if}
		</div>
	{:else}
		<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
			{#each spacesVm.visibleSpaces as space, i (space.id)}
				<div transition:flyUp={{ delay: createStagger(i, 42, 80) }}>
					<SpaceCard
						{space}
						href="/spaces/{space.id}"
						onEdit={() => goto(`/spaces/${space.id}/edit`)}
						onDelete={() => openDelete(space)}
					/>
				</div>
			{/each}
		</div>
	{/if}
</div>

<Dialog bind:open={deleteOpen}>
	<DialogContent>
		<DialogHeader>
			<DialogTitle>Delete “{deleteTarget?.name}”?</DialogTitle>
			<DialogDescription>{DELETE_SPACE_MESSAGE}</DialogDescription>
		</DialogHeader>
		<DialogFooter class="gap-2 sm:justify-end">
			<Button variant="outline" onclick={() => (deleteOpen = false)} disabled={deleting}>
				Cancel
			</Button>
			<Button variant="destructive" onclick={confirmDelete} disabled={deleting}>
				{deleting ? 'Deleting…' : 'Delete space'}
			</Button>
		</DialogFooter>
	</DialogContent>
</Dialog>
