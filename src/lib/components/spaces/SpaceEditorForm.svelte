<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { SPACE_ICON_CHOICES } from '#lib/spaces/constants.js';
	import { slugifyName } from '#lib/spaces/slug.js';
	import type { SpaceEditorPayload, SpaceDTO } from '#lib/spaces/spaces-view-model.svelte.js';

	let {
		mode,
		space = null,
		knownCategories = [],
		submitting = false,
		onSubmit,
		onCancel
	}: {
		mode: 'create' | 'edit';
		space?: SpaceDTO | null;
		knownCategories?: string[];
		submitting?: boolean;
		onSubmit: (payload: SpaceEditorPayload) => void | Promise<void>;
		onCancel?: () => void;
	} = $props();

	let name = $state(space?.name ?? '');
	let slug = $state(space?.slug ?? '');
	let slugTouched = $state(mode === 'edit');
	let icon = $state(space?.icon ?? 'folder');
	let color = $state(space?.color ?? '');
	let category = $state(space?.category ?? '');

	const filteredCategories = $derived(
		knownCategories.filter((c) => c !== '__all__' && c.length > 0)
	);

	const canSubmit = $derived(
		name.trim().length > 0 && (mode === 'edit' || slug.trim().length > 0) && !submitting
	);

	$effect(() => {
		if (mode === 'create' && !slugTouched && name.trim()) {
			slug = slugifyName(name);
		}
	});

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		if (!canSubmit) return;
		await onSubmit({
			name: name.trim(),
			slug: slug.trim().toLowerCase(),
			icon,
			color: color.trim() || null,
			category: category.trim() || null
		});
	}
</script>

<form class="flex flex-col gap-6" onsubmit={handleSubmit}>
	<div class="flex flex-col gap-2">
		<label class="text-sm font-medium" for="space-name">Name</label>
		<Input id="space-name" bind:value={name} required autocomplete="off" />
	</div>

	{#if mode === 'create'}
		<div class="flex flex-col gap-2">
			<label class="text-sm font-medium" for="space-slug">Slug</label>
			<Input
				id="space-slug"
				bind:value={slug}
				required
				autocomplete="off"
				oninput={() => {
					slugTouched = true;
				}}
			/>
			<p class="text-muted-foreground text-xs">Lowercase with dashes. Immutable after creation.</p>
		</div>
	{:else if space}
		<div class="flex flex-col gap-1">
			<span class="text-sm font-medium">Slug</span>
			<p class="text-muted-foreground font-mono text-sm">{space.slug}</p>
		</div>
	{/if}

	<div class="flex flex-col gap-2">
		<label class="text-sm font-medium" for="space-icon">Icon</label>
		<select
			id="space-icon"
			class="border-input bg-background rounded-lg border px-3 py-2 text-sm"
			bind:value={icon}
		>
			{#each SPACE_ICON_CHOICES as choice (choice)}
				<option value={choice}>{choice}</option>
			{/each}
		</select>
	</div>

	<div class="flex flex-col gap-2">
		<label class="text-sm font-medium" for="space-category">Category</label>
		<Input
			id="space-category"
			bind:value={category}
			autocomplete="off"
			placeholder="e.g. ai, work"
		/>
		{#if filteredCategories.length > 0}
			<div class="flex flex-wrap gap-2">
				{#each filteredCategories as cat (cat)}
					<button
						type="button"
						class="border-border hover:border-primary/40 rounded-full border px-3 py-1 text-xs capitalize"
						onclick={() => {
							category = cat;
						}}
					>
						{cat}
					</button>
				{/each}
			</div>
		{/if}
	</div>

	<div class="flex flex-col gap-2">
		<label class="text-sm font-medium" for="space-color">Color (optional)</label>
		<Input id="space-color" bind:value={color} autocomplete="off" placeholder="#FFAA00" />
	</div>

	<div class="flex gap-2">
		{#if onCancel}
			<Button type="button" variant="outline" class="flex-1" onclick={onCancel}>Cancel</Button>
		{/if}
		<Button type="submit" class="flex-1" disabled={!canSubmit}>
			{submitting ? 'Saving…' : mode === 'create' ? 'Create space' : 'Save changes'}
		</Button>
	</div>
</form>
