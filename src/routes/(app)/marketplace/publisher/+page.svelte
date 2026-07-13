<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import { session } from '$lib/stores/session.svelte';
	import type {
		MarketplacePlugin,
		MarketplacePublisher,
		MarketplaceSubmission,
		MarketplaceVersion,
		PluginCategory,
		PluginPermission
	} from '$lib/marketplace/types';
	import { CheckCircle2, Clock3, PackagePlus, Send } from '@lucide/svelte';

	let publisher = $state<MarketplacePublisher | null>(null);
	let submissions = $state<MarketplaceSubmission[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let handle = $state('');
	let displayName = $state('');
	let websiteURL = $state('');
	let bio = $state('');
	let slug = $state('');
	let name = $state('');
	let summary = $state('');
	let description = $state('');
	let category = $state<PluginCategory>('skill');
	let version = $state('1.0.0');
	let runtimeKind = $state<'declarative' | 'wasm'>('declarative');
	let artifactKey = $state('');
	let artifactSHA256 = $state('');
	let artifactSignature = $state('');
	let wasmFile = $state<File | null>(null);
	let permissions = $state<PluginPermission[]>([]);
	let toolName = $state('run');
	let toolDescription = $state('Run this extension');
	let notice = $state<string | null>(null);

	const permissionOptions: PluginPermission[] = [
		'memory.read',
		'memory.write',
		'vault.read',
		'vault.write',
		'network.fetch',
		'output.emit'
	];

	onMount(() => void load());

	async function load() {
		loading = true;
		try {
			publisher = await session.api.request<MarketplacePublisher>('/v1/marketplace/publisher');
			const response = await session.api.request<{ items: MarketplaceSubmission[] }>(
				'/v1/marketplace/publisher/submissions'
			);
			submissions = response.items;
		} catch {
			publisher = null;
		} finally {
			loading = false;
		}
	}

	async function apply(event: SubmitEvent) {
		event.preventDefault();
		error = null;
		try {
			publisher = await session.api.request<MarketplacePublisher>(
				'/v1/marketplace/publisher/apply',
				{
					method: 'POST',
					body: { handle, displayName, websiteURL: websiteURL || null, bio: bio || null }
				}
			);
		} catch {
			error = 'The publisher application could not be saved.';
		}
	}

	function togglePermission(permission: PluginPermission, checked: boolean) {
		permissions = checked
			? [...permissions, permission]
			: permissions.filter((item) => item !== permission);
	}

	async function createAndSubmit(event: SubmitEvent) {
		event.preventDefault();
		notice = null;
		try {
			await session.api.request<MarketplacePlugin>('/v1/marketplace/publisher/plugins', {
				method: 'POST',
				body: { slug, name, summary, description, category, screenshots: [] }
			});
			if (runtimeKind === 'wasm') {
				if (!wasmFile) throw new Error('WASM file required');
				const bytesBase64 = await readBase64(wasmFile);
				const artifact = await session.api.request<{
					artifactKey: string;
					sha256: string;
					signature: string;
				}>(`/v1/marketplace/publisher/plugins/${encodeURIComponent(slug)}/artifacts`, {
					method: 'POST',
					body: { fileName: wasmFile.name, bytesBase64 }
				});
				artifactKey = artifact.artifactKey;
				artifactSHA256 = artifact.sha256;
				artifactSignature = artifact.signature;
			}
			const created = await session.api.request<MarketplaceVersion>(
				`/v1/marketplace/publisher/plugins/${encodeURIComponent(slug)}/versions`,
				{
					method: 'POST',
					body: {
						version,
						runtimeKind,
						permissions,
						networkHosts: [],
						configFields: [],
						artifactKey: runtimeKind === 'wasm' ? artifactKey : null,
						artifactSHA256: runtimeKind === 'wasm' ? artifactSHA256 : null,
						artifactSignature: runtimeKind === 'wasm' ? artifactSignature : null,
						manifestJSON:
							runtimeKind === 'wasm'
								? JSON.stringify({
										schemaVersion: 1,
										tools: [{ name: toolName, description: toolDescription }]
									})
								: null
					}
				}
			);
			const submitted = await session.api.request<MarketplaceSubmission>(
				`/v1/marketplace/publisher/plugins/${encodeURIComponent(slug)}/versions/${created.id}/submit`,
				{ method: 'POST' }
			);
			submissions = [submitted, ...submissions];
			notice = submitted.validationErrors.length
				? 'Validation found issues. Review them below.'
				: 'Submitted for review.';
		} catch {
			notice = 'The package could not be submitted. Check that the slug and version are unique.';
		}
	}

	function readBase64(file: File): Promise<string> {
		return new Promise((resolve, reject) => {
			const reader = new FileReader();
			reader.onerror = () => reject(reader.error ?? new Error('File read failed'));
			reader.onload = () => resolve(String(reader.result).split(',', 2)[1] ?? '');
			reader.readAsDataURL(file);
		});
	}
</script>

<svelte:head><title>Publisher dashboard - LuminaVault</title></svelte:head>

<div class="mx-auto flex max-w-5xl flex-col gap-7 pb-12">
	<header>
		<a class="text-primary text-sm hover:underline" href="/marketplace">Marketplace</a>
		<h1 class="mt-2 text-3xl tracking-tight lv-display">Publisher dashboard</h1>
		<p class="text-muted-foreground mt-2 max-w-2xl text-sm">
			Submit free skills, workflows, and sandboxed tools for review.
		</p>
	</header>

	{#if loading}<div class="border-border bg-card/45 h-56 animate-pulse rounded-2xl border"></div>
	{:else if !publisher}
		<form
			class="border-border bg-card/55 grid gap-4 rounded-2xl border p-6 sm:grid-cols-2"
			onsubmit={apply}
		>
			<div class="sm:col-span-2">
				<h2 class="font-semibold">Apply to publish</h2>
				<p class="text-muted-foreground mt-1 text-sm">
					Applications are reviewed before packages can be submitted.
				</p>
			</div>
			<label class="text-sm" for="publisher-handle"
				>Publisher handle<input
					id="publisher-handle"
					class="border-border bg-background mt-1 w-full rounded-lg border"
					required
					bind:value={handle}
				/></label
			>
			<label class="text-sm" for="publisher-name"
				>Display name<input
					id="publisher-name"
					class="border-border bg-background mt-1 w-full rounded-lg border"
					required
					bind:value={displayName}
				/></label
			>
			<label class="text-sm sm:col-span-2" for="publisher-url"
				>Website<input
					id="publisher-url"
					type="url"
					class="border-border bg-background mt-1 w-full rounded-lg border"
					bind:value={websiteURL}
				/></label
			>
			<label class="text-sm sm:col-span-2" for="publisher-bio"
				>About your work<textarea
					id="publisher-bio"
					class="border-border bg-background mt-1 w-full rounded-lg border"
					rows="4"
					bind:value={bio}></textarea></label
			>
			{#if error}<p class="text-destructive text-sm sm:col-span-2" role="alert">{error}</p>{/if}
			<Button class="sm:col-span-2" type="submit">Submit application</Button>
		</form>
	{:else}
		<section
			class="border-border bg-card/55 flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5"
		>
			<div>
				<p class="font-semibold">{publisher.displayName}</p>
				<p class="text-muted-foreground text-sm">@{publisher.handle}</p>
			</div>
			<span class="flex items-center gap-2 text-sm"
				>{#if publisher.verified}<CheckCircle2 class="text-primary size-4" />Approved{:else}<Clock3
						class="size-4"
					/>Review pending{/if}</span
			>
		</section>

		{#if publisher.verified}
			<form
				class="border-border bg-card/55 grid gap-4 rounded-2xl border p-6 md:grid-cols-2"
				onsubmit={createAndSubmit}
			>
				<div class="md:col-span-2">
					<h2 class="flex items-center gap-2 font-semibold">
						<PackagePlus class="size-5" />Submit a package
					</h2>
					<p class="text-muted-foreground mt-1 text-sm">
						Metadata and permissions become immutable when this version is approved.
					</p>
				</div>
				<label class="text-sm" for="plugin-slug"
					>Slug<input
						id="plugin-slug"
						class="border-border bg-background mt-1 w-full rounded-lg border"
						required
						pattern="[a-z0-9-]+"
						bind:value={slug}
					/></label
				>
				<label class="text-sm" for="plugin-name"
					>Name<input
						id="plugin-name"
						class="border-border bg-background mt-1 w-full rounded-lg border"
						required
						bind:value={name}
					/></label
				>
				<label class="text-sm md:col-span-2" for="plugin-summary"
					>Summary<input
						id="plugin-summary"
						class="border-border bg-background mt-1 w-full rounded-lg border"
						required
						bind:value={summary}
					/></label
				>
				<label class="text-sm md:col-span-2" for="plugin-description"
					>Description<textarea
						id="plugin-description"
						class="border-border bg-background mt-1 w-full rounded-lg border"
						rows="5"
						required
						bind:value={description}></textarea></label
				>
				<label class="text-sm" for="plugin-category"
					>Category<select
						id="plugin-category"
						class="border-border bg-background mt-1 w-full rounded-lg border"
						bind:value={category}
						>{#each ['skill', 'connector', 'capture', 'memory', 'export', 'ui', 'theme'] as value}<option
								{value}>{value}</option
							>{/each}</select
					></label
				>
				<label class="text-sm" for="plugin-version"
					>Version<input
						id="plugin-version"
						class="border-border bg-background mt-1 w-full rounded-lg border"
						required
						bind:value={version}
					/></label
				>
				<label class="text-sm md:col-span-2" for="runtime-kind"
					>Runtime<select
						id="runtime-kind"
						class="border-border bg-background mt-1 w-full rounded-lg border"
						bind:value={runtimeKind}
						><option value="declarative">Declarative</option><option value="wasm"
							>WebAssembly</option
						></select
					></label
				>
				{#if runtimeKind === 'wasm'}
					<label class="text-sm" for="tool-name"
						>Tool name<input
							id="tool-name"
							class="border-border bg-background mt-1 w-full rounded-lg border"
							pattern={'[a-z][a-z0-9_-]{1,63}'}
							required
							bind:value={toolName}
						/></label
					>
					<label class="text-sm" for="tool-description"
						>Tool description<input
							id="tool-description"
							class="border-border bg-background mt-1 w-full rounded-lg border"
							required
							bind:value={toolDescription}
						/></label
					>
					<label class="text-sm md:col-span-2" for="artifact-file"
						>WebAssembly module<input
							id="artifact-file"
							type="file"
							accept=".wasm,application/wasm"
							class="border-border bg-background mt-1 w-full rounded-lg border text-sm"
							required
							onchange={(event) => {
								wasmFile = event.currentTarget.files?.item(0) ?? null;
							}}
						/></label
					>
				{/if}
				<fieldset class="md:col-span-2">
					<legend class="text-sm font-medium">Requested permissions</legend>
					<div class="mt-2 grid gap-2 sm:grid-cols-2">
						{#each permissionOptions as permission}<label
								class="border-border flex min-h-11 items-center gap-3 rounded-xl border px-3 text-sm"
								><input
									type="checkbox"
									checked={permissions.includes(permission)}
									onchange={(event) => togglePermission(permission, event.currentTarget.checked)}
								/>{permission}</label
							>{/each}
					</div>
				</fieldset>
				{#if notice}<p class="text-muted-foreground text-sm md:col-span-2" role="status">
						{notice}
					</p>{/if}
				<Button class="gap-2 md:col-span-2" type="submit"
					><Send class="size-4" />Validate and submit</Button
				>
			</form>
		{/if}
	{/if}

	{#if submissions.length}<section>
			<h2 class="mb-3 font-semibold">Submission history</h2>
			<div class="grid gap-3 md:grid-cols-2">
				{#each submissions as submission (submission.id)}<article
						class="border-border rounded-2xl border p-4"
					>
						<div class="flex justify-between gap-3">
							<strong>{submission.pluginSlug}</strong><span
								class="text-muted-foreground text-xs capitalize"
								>{submission.status.replace('_', ' ')}</span
							>
						</div>
						{#if submission.validationErrors.length}<ul
								class="text-destructive mt-3 list-inside list-disc text-xs"
							>
								{#each submission.validationErrors as issue}<li>
										{issue.replaceAll('_', ' ')}
									</li>{/each}
							</ul>{/if}{#if submission.reviewNote}<p class="text-muted-foreground mt-3 text-sm">
								{submission.reviewNote}
							</p>{/if}
					</article>{/each}
			</div>
		</section>{/if}
</div>
