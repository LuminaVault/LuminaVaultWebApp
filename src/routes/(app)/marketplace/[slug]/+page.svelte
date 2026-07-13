<script lang="ts">
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import { marketplaceStore } from '$lib/marketplace/marketplace-store.svelte';
	import type {
		MarketplacePlugin,
		MarketplaceReview,
		PluginPermission
	} from '$lib/marketplace/types';
	import { ArrowLeft, Check, ExternalLink, LockKeyhole, ShieldCheck, Star } from '@lucide/svelte';

	let plugin = $state<MarketplacePlugin | null>(null);
	let reviews = $state<MarketplaceReview[]>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let selectedPermissions = $state<PluginPermission[]>([]);
	let config = $state<Record<string, string>>({});
	let installing = $state(false);
	let installMessage = $state<string | null>(null);
	let rating = $state(5);
	let reviewBody = $state('');

	const permissionLabels: Record<PluginPermission, string> = {
		'memory.read': 'Read memories',
		'memory.write': 'Create memories',
		'vault.read': 'Read vault files',
		'vault.write': 'Create or update vault files',
		'network.fetch': 'Contact the listed websites',
		'output.emit': 'Return structured output'
	};

	let hasAllPermissions = $derived(
		plugin?.latestVersion.permissions.every((permission) =>
			selectedPermissions.includes(permission)
		) ?? false
	);
	let currentInstall = $derived(
		plugin ? marketplaceStore.installsBySlug.get(plugin.slug) : undefined
	);
	let isUpgrade = $derived(
		currentInstall?.marketplaceVersionId !== undefined &&
			currentInstall.marketplaceVersionId !== plugin?.latestVersion.id
	);
	let addedPermissions = $derived(
		plugin?.latestVersion.permissions.filter(
			(permission) => !currentInstall?.grantedPermissions.includes(permission)
		) ?? []
	);

	onMount(() => {
		void load();
	});

	async function load() {
		loading = true;
		error = null;
		try {
			const slug = page.params.slug;
			if (!slug) throw new Error('Missing marketplace slug');
			const [loadedPlugin, loadedReviews] = await Promise.all([
				marketplaceStore.detail(slug),
				marketplaceStore.reviews(slug),
				marketplaceStore.refreshInstalls()
			]);
			plugin = loadedPlugin;
			reviews = loadedReviews;
			selectedPermissions =
				marketplaceStore.installsBySlug
					.get(slug)
					?.grantedPermissions.filter((permission) =>
						loadedPlugin.latestVersion.permissions.includes(permission)
					) ?? [];
		} catch {
			error = 'This marketplace listing could not be loaded.';
		} finally {
			loading = false;
		}
	}

	function togglePermission(permission: PluginPermission, checked: boolean) {
		selectedPermissions = checked
			? [...selectedPermissions, permission]
			: selectedPermissions.filter((item) => item !== permission);
	}

	async function install() {
		if (!plugin || !hasAllPermissions) return;
		installing = true;
		installMessage = null;
		try {
			const upgrading = isUpgrade;
			await marketplaceStore.install(plugin, selectedPermissions, config);
			installMessage = upgrading ? 'Upgrade installed.' : 'Installed and ready to use.';
		} catch {
			installMessage = 'Installation failed. Check the required configuration and try again.';
		} finally {
			installing = false;
		}
	}

	async function submitRating(event: SubmitEvent) {
		event.preventDefault();
		if (!plugin) return;
		try {
			const saved = await marketplaceStore.rate(plugin.slug, rating, reviewBody);
			reviews = [saved, ...reviews.filter((item) => item.id !== saved.id)];
			reviewBody = '';
		} catch {
			installMessage = 'Install this extension before rating it.';
		}
	}

	async function uninstall() {
		if (!plugin) return;
		const current = marketplaceStore.installsBySlug.get(plugin.slug);
		if (!current) return;
		installing = true;
		try {
			await marketplaceStore.uninstall(current);
			selectedPermissions = [];
			installMessage = 'Extension uninstalled.';
		} catch {
			installMessage = 'The extension could not be uninstalled.';
		} finally {
			installing = false;
		}
	}
</script>

<svelte:head><title>{plugin?.name ?? 'Marketplace'} - LuminaVault Marketplace</title></svelte:head>

<div class="mx-auto max-w-6xl pb-12">
	<a
		href="/marketplace"
		class="text-muted-foreground hover:text-foreground inline-flex items-center gap-2 text-sm"
	>
		<ArrowLeft class="size-4" />Marketplace
	</a>

	{#if loading}
		<div class="border-border bg-card/45 mt-6 h-80 animate-pulse rounded-2xl border"></div>
	{:else if error || !plugin}
		<div class="border-destructive/40 bg-destructive/5 mt-6 rounded-2xl border p-6" role="alert">
			<p class="text-destructive text-sm">{error ?? 'Listing not found.'}</p>
			<Button class="mt-4" variant="outline" onclick={() => void load()}>Try again</Button>
		</div>
	{:else}
		<div class="mt-6 grid gap-7 lg:grid-cols-[1fr_22rem]">
			<main class="min-w-0">
				<header class="flex items-start gap-4">
					{#if plugin.iconURL}<img
							src={plugin.iconURL}
							alt=""
							class="size-16 rounded-2xl object-cover"
						/>
					{:else}<div
							class="bg-primary/10 text-primary grid size-16 place-items-center rounded-2xl"
						>
							<LockKeyhole class="size-7" />
						</div>{/if}
					<div>
						<h1 class="text-3xl tracking-tight lv-display">{plugin.name}</h1>
						<p class="text-muted-foreground mt-2 text-sm">{plugin.summary}</p>
						<p class="mt-2 flex items-center gap-1.5 text-sm">
							{plugin.publisher.displayName}
							{#if plugin.publisher.verified}<ShieldCheck
									class="text-primary size-4"
									aria-label="Verified publisher"
								/>{/if}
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
							/>
						{/each}
					</div>
				{/if}

				<section class="mt-8">
					<h2 class="font-semibold">About this extension</h2>
					<p class="text-muted-foreground mt-3 whitespace-pre-line text-sm leading-7">
						{plugin.description}
					</p>
				</section>

				<section class="mt-8" aria-labelledby="reviews-heading">
					<div class="flex items-center justify-between gap-3">
						<h2 id="reviews-heading" class="font-semibold">Ratings and reviews</h2>
						<p class="flex items-center gap-1 text-sm">
							<Star class="size-4" />{plugin.ratingAverage.toFixed(1)} ({plugin.ratingCount})
						</p>
					</div>
					<form class="border-border mt-4 rounded-2xl border p-4" onsubmit={submitRating}>
						<label class="text-sm font-medium" for="rating">Your rating</label>
						<select
							id="rating"
							class="border-border bg-background mt-2 block rounded-lg border text-sm"
							bind:value={rating}
						>
							{#each [5, 4, 3, 2, 1] as value}<option {value}>{value} stars</option>{/each}
						</select>
						<label class="mt-4 block text-sm font-medium" for="review-body">Review</label>
						<textarea
							id="review-body"
							class="border-border bg-background mt-2 w-full rounded-lg border text-sm"
							rows="3"
							maxlength="2000"
							bind:value={reviewBody}></textarea>
						<Button class="mt-3" type="submit" variant="outline">Save review</Button>
					</form>
					{#if reviews.length === 0}<p class="text-muted-foreground mt-4 text-sm">
							No reviews yet.
						</p>
					{:else}<div class="mt-4 grid gap-3 sm:grid-cols-2">
							{#each reviews as review (review.id)}<article
									class="border-border rounded-2xl border p-4"
								>
									<p class="flex items-center justify-between gap-3 text-sm">
										<strong>{review.authorUsername}</strong><span>{review.rating}/5</span>
									</p>
									{#if review.body}<p class="text-muted-foreground mt-2 text-sm leading-6">
											{review.body}
										</p>{/if}
								</article>{/each}
						</div>{/if}
				</section>
			</main>

			<aside class="border-border bg-card/55 h-fit rounded-2xl border p-5 lg:sticky lg:top-6">
				<p class="text-sm font-semibold">Install {plugin.latestVersion.version}</p>
				<p class="text-muted-foreground mt-1 text-xs capitalize">
					{plugin.latestVersion.runtimeKind} runtime
				</p>
				<div class="mt-5">
					<p class="text-sm font-medium">Requested permissions</p>
					{#if isUpgrade && addedPermissions.length > 0}
						<p
							class="border-warning/40 bg-warning/10 mt-2 rounded-lg border p-2 text-xs"
							role="alert"
						>
							This upgrade adds {addedPermissions.length} permission{addedPermissions.length === 1
								? ''
								: 's'}. Review and approve each new capability before continuing.
						</p>
					{/if}
					{#if plugin.latestVersion.permissions.length === 0}
						<p class="text-muted-foreground mt-2 text-xs">No data permissions requested.</p>
					{:else}
						<div class="mt-3 grid gap-2">
							{#each plugin.latestVersion.permissions as permission (permission)}
								<label
									class="border-border flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2 text-sm"
								>
									<input
										type="checkbox"
										checked={selectedPermissions.includes(permission)}
										onchange={(event) => togglePermission(permission, event.currentTarget.checked)}
									/>
									{permissionLabels[permission]}
								</label>
							{/each}
						</div>
					{/if}
				</div>
				{#if plugin.latestVersion.networkHosts.length}<p class="text-muted-foreground mt-3 text-xs">
						Allowed hosts: {plugin.latestVersion.networkHosts.join(', ')}
					</p>{/if}
				{#if plugin.configFields.length}<div class="mt-5 grid gap-3">
						{#each plugin.configFields as field (field.key)}<label
								class="text-sm"
								for={`config-${field.key}`}
								>{field.label}
								<input
									id={`config-${field.key}`}
									type={field.kind === 'secret'
										? 'password'
										: field.kind === 'url'
											? 'url'
											: 'text'}
									class="border-border bg-background mt-1 w-full rounded-lg border text-sm"
									required={field.isRequired}
									placeholder={field.placeholder ?? ''}
									bind:value={config[field.key]}
								/>
							</label>{/each}
					</div>{/if}
				<Button
					class="mt-5 w-full gap-2"
					disabled={!hasAllPermissions || installing}
					onclick={() => void install()}
				>
					{#if currentInstall}<Check class="size-4" />{isUpgrade
							? 'Upgrade'
							: 'Save settings'}{:else}<LockKeyhole class="size-4" />Install{/if}
				</Button>
				{#if currentInstall}
					<Button
						class="mt-2 w-full"
						variant="destructive"
						disabled={installing}
						onclick={() => void uninstall()}>Uninstall</Button
					>
				{/if}
				{#if installMessage}<p class="text-muted-foreground mt-3 text-xs" role="status">
						{installMessage}
					</p>{/if}
				{#if plugin.publisher.websiteURL}<a
						class="text-primary mt-4 flex items-center gap-1 text-xs hover:underline"
						href={plugin.publisher.websiteURL}
						target="_blank"
						rel="noreferrer">Publisher website <ExternalLink class="size-3.5" /></a
					>{/if}
			</aside>
		</div>
	{/if}
</div>
