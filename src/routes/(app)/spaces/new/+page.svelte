<script lang="ts">
	import { setPageTitle } from '#lib/navigation/page-chrome.svelte.js';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import SpaceEditorForm from '#lib/components/spaces/SpaceEditorForm.svelte';
	import { spacesVm } from '#lib/spaces/spaces-view-model.svelte.js';

	let submitting = $state(false);
	let error = $state<string | null>(null);

	onMount(() => {
		if (spacesVm.spaces.length === 0) void spacesVm.load();
	});

	async function handleSubmit(payload: Parameters<typeof spacesVm.create>[0]) {
		submitting = true;
		error = null;
		try {
			await spacesVm.create(payload);
			await goto(resolve('spaces'));
		} catch (err) {
			error = spacesVm.error ?? (err instanceof Error ? err.message : 'Could not create space.');
		} finally {
			submitting = false;
		}
	}

	setPageTitle(() => 'New space');
</script>

<div class="mx-auto flex w-full max-w-lg flex-col gap-6">
	<header>
		<p class="text-muted-foreground mt-1 text-sm">Create a folder for your notes.</p>
	</header>

	{#if error}
		<p class="text-destructive text-sm" role="alert">{error}</p>
	{/if}

	<SpaceEditorForm
		mode="create"
		knownCategories={spacesVm.categories}
		{submitting}
		onSubmit={handleSubmit}
		onCancel={() => goto(resolve('spaces'))}
	/>
</div>
