<script lang="ts">
	import { setPageTitle } from '#lib/navigation/page-chrome.svelte.js';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import SpaceEditorForm from '#lib/components/spaces/SpaceEditorForm.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { spacesVm, type SpaceDTO } from '#lib/spaces/spaces-view-model.svelte.js';

	let space = $state<SpaceDTO | null>(null);
	let loading = $state(true);
	let submitting = $state(false);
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

	async function handleSubmit(payload: Parameters<typeof spacesVm.update>[1]) {
		if (!space) return;
		submitting = true;
		error = null;
		try {
			await spacesVm.update(space.id, payload);
			await goto(resolve('spaces'));
		} catch (err) {
			error = spacesVm.error ?? (err instanceof Error ? err.message : 'Could not save space.');
		} finally {
			submitting = false;
		}
	}

	setPageTitle(() => (space ? `Edit ${space.name}` : 'Edit space'));
</script>

<div class="mx-auto flex w-full max-w-lg flex-col gap-6">
	{#if loading}
		<p class="text-muted-foreground text-sm">Loading…</p>
	{:else if error && !space}
		<p class="text-destructive text-sm" role="alert">{error}</p>
		<Button variant="outline" href={resolve('spaces')}>Back to spaces</Button>
	{:else if space}
		<header>
			<p class="text-muted-foreground mt-1 text-sm">{space.name}</p>
		</header>

		{#if error}
			<p class="text-destructive text-sm" role="alert">{error}</p>
		{/if}

		{#key space.id}
			<SpaceEditorForm
				mode="edit"
				{space}
				knownCategories={spacesVm.categories}
				{submitting}
				onSubmit={handleSubmit}
				onCancel={() => goto(resolve('spaces'))}
			/>
		{/key}
	{/if}
</div>
