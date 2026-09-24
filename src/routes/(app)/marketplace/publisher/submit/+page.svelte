<script lang="ts">
	// The package submission form. Only approved publishers can submit, so
	// unapproved ones get told where they stand instead of a form that 403s.
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import {
		CATEGORY_OPTIONS,
		PERMISSION_OPTIONS,
		emptyPackageDraft,
		publisherStore,
		type PackageDraft
	} from '#lib/marketplace/publisher-store.svelte.js';
	import type { PluginPermission } from '#lib/marketplace/types.js';
	import PackagePlus from '@lucide/svelte/icons/package-plus';
	import Send from '@lucide/svelte/icons/send';

	const store = publisherStore;

	let draft = $state<PackageDraft>(emptyPackageDraft());

	function togglePermission(permission: PluginPermission, checked: boolean) {
		draft.permissions = checked
			? [...draft.permissions, permission]
			: draft.permissions.filter((item) => item !== permission);
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (await store.createAndSubmit(draft)) draft = emptyPackageDraft();
	}
</script>

{#if store.loading}
	<div class="border-border bg-card/45 h-56 animate-pulse rounded-2xl border"></div>
{:else if !store.isVerified}
	<div class="border-border bg-card/55 rounded-2xl border p-6">
		<h3 class="font-semibold">Not approved yet</h3>
		<p class="text-muted-foreground mt-1 text-sm">
			{#if store.publisher}
				Your publisher application is still in review. Packages can be submitted once it is
				approved.
			{:else}
				<a href={resolve('marketplace/publisher')} class="text-primary hover:underline"
					>Apply to publish</a
				>

				before submitting a package.
			{/if}
		</p>
	</div>
{:else}
	<form
		class="border-border bg-card/55 grid gap-4 rounded-2xl border p-6 md:grid-cols-2"
		onsubmit={submit}
	>
		<div class="md:col-span-2">
			<h3 class="flex items-center gap-2 font-semibold">
				<PackagePlus class="size-5" aria-hidden="true" />Submit a package
			</h3>
			<p class="text-muted-foreground mt-1 text-sm">
				Metadata and permissions become immutable when this version is approved.
			</p>
		</div>

		<label class="text-sm" for="plugin-slug">
			Slug
			<Input id="plugin-slug" class="mt-1" required pattern="[a-z0-9-]+" bind:value={draft.slug} />
		</label>
		<label class="text-sm" for="plugin-name">
			Name
			<Input id="plugin-name" class="mt-1" required bind:value={draft.name} />
		</label>
		<label class="text-sm md:col-span-2" for="plugin-summary">
			Summary
			<Input id="plugin-summary" class="mt-1" required bind:value={draft.summary} />
		</label>
		<label class="text-sm md:col-span-2" for="plugin-description">
			Description
			<textarea
				id="plugin-description"
				class="border-input bg-background mt-1 w-full rounded-lg border px-2.5 py-1 text-sm"
				rows="5"
				required
				bind:value={draft.description}></textarea>
		</label>
		<label class="text-sm" for="plugin-category">
			Category
			<select
				id="plugin-category"
				class="border-input bg-background mt-1 w-full rounded-lg border px-2.5 py-1.5 text-sm capitalize"
				bind:value={draft.category}
			>
				{#each CATEGORY_OPTIONS as value (value)}
					<option {value}>{value}</option>
				{/each}
			</select>
		</label>
		<label class="text-sm" for="plugin-version">
			Version
			<Input id="plugin-version" class="mt-1" required bind:value={draft.version} />
		</label>
		<label class="text-sm md:col-span-2" for="runtime-kind">
			Runtime
			<select
				id="runtime-kind"
				class="border-input bg-background mt-1 w-full rounded-lg border px-2.5 py-1.5 text-sm"
				bind:value={draft.runtimeKind}
			>
				<option value="declarative">Declarative</option>
				<option value="wasm">WebAssembly</option>
			</select>
		</label>

		{#if draft.runtimeKind === 'wasm'}
			<label class="text-sm" for="tool-name">
				Tool name
				<Input
					id="tool-name"
					class="mt-1"
					pattern={'[a-z][a-z0-9_-]{1,63}'}
					required
					bind:value={draft.toolName}
				/>
			</label>
			<label class="text-sm" for="tool-description">
				Tool description
				<Input id="tool-description" class="mt-1" required bind:value={draft.toolDescription} />
			</label>
			<label class="text-sm md:col-span-2" for="artifact-file">
				WebAssembly module
				<input
					id="artifact-file"
					type="file"
					accept=".wasm,application/wasm"
					class="border-input bg-background mt-1 w-full rounded-lg border px-2.5 py-1 text-sm"
					required
					onchange={(event) => {
						draft.wasmFile = event.currentTarget.files?.item(0) ?? null;
					}}
				/>
			</label>
		{/if}

		<fieldset class="md:col-span-2">
			<legend class="text-sm font-medium">Requested permissions</legend>
			<div class="mt-2 grid gap-2 sm:grid-cols-2">
				{#each PERMISSION_OPTIONS as permission (permission)}
					<label
						class="border-border flex min-h-11 items-center gap-3 rounded-xl border px-3 text-sm"
					>
						<input
							type="checkbox"
							checked={draft.permissions.includes(permission)}
							onchange={(event) => togglePermission(permission, event.currentTarget.checked)}
						/>{permission}
					</label>
				{/each}
			</div>
		</fieldset>

		{#if store.notice}
			<p class="text-muted-foreground text-sm md:col-span-2" role="status">{store.notice}</p>
		{/if}
		<Button class="w-fit gap-2 md:col-span-2" type="submit">
			<Send class="size-4" aria-hidden="true" />Validate and submit
		</Button>
	</form>
{/if}
