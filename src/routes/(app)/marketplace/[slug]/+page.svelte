<script lang="ts">
	import { setPageTitle } from '#lib/navigation/page-chrome.svelte.js';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import PluginHeader from '#lib/components/marketplace/PluginHeader.svelte';
	import PluginInstallPanel from '#lib/components/marketplace/PluginInstallPanel.svelte';
	import PluginReviews from '#lib/components/marketplace/PluginReviews.svelte';
	import { marketplaceStore } from '#lib/marketplace/marketplace-store.svelte.js';
	import type {
		MarketplacePlugin,
		MarketplaceReview,
		PluginPermission
	} from '#lib/marketplace/types.js';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';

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

	async function submitRating() {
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

	setPageTitle(() => plugin?.name);
</script>

<svelte:head><title>{plugin?.name ?? 'Marketplace'} - LuminaVault Marketplace</title></svelte:head>

<div class="mx-auto max-w-6xl pb-12">
	<a
		href={resolve('marketplace')}
		class="text-muted-foreground hover:text-foreground inline-flex items-center gap-2 text-sm"
	>
		<ArrowLeft class="size-4" aria-hidden="true" />Marketplace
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
			<div class="min-w-0">
				<PluginHeader {plugin} />
				<PluginReviews
					{plugin}
					{reviews}
					bind:rating
					bind:body={reviewBody}
					onSubmit={() => void submitRating()}
				/>
			</div>

			<PluginInstallPanel
				{plugin}
				{currentInstall}
				{isUpgrade}
				{addedPermissions}
				{selectedPermissions}
				bind:config
				{installing}
				{hasAllPermissions}
				message={installMessage}
				onTogglePermission={togglePermission}
				onInstall={() => void install()}
				onUninstall={() => void uninstall()}
			/>
		</div>
	{/if}
</div>
