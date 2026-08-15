<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import MetricTile from '$lib/components/parity/MetricTile.svelte';
	import PageHeader from '$lib/components/parity/PageHeader.svelte';
	import StatePanel from '$lib/components/parity/StatePanel.svelte';
	import { parityEndpoints } from '$lib/parity/endpoints';
	import type { PluginCatalogListResponse, PluginInstallsListResponse } from '$lib/parity/types';
	import { session } from '$lib/stores/session.svelte';
	import { ArrowLeft, RefreshCw } from '@lucide/svelte';

	let catalog = $state<PluginCatalogListResponse['items']>([]);
	let installs = $state<PluginInstallsListResponse['items']>([]);
	let loading = $state(true);
	let error = $state<string | null>(null);

	const enabledInstalls = $derived(
		installs.filter((install) => install.status === 'enabled').length
	);

	async function load() {
		loading = true;
		error = null;
		try {
			const [catalogResponse, installResponse] = await Promise.all([
				session.api.request<PluginCatalogListResponse>(parityEndpoints.system.pluginsCatalog()),
				session.api.request<PluginInstallsListResponse>(parityEndpoints.system.pluginInstalls())
			]);
			catalog = catalogResponse.items ?? [];
			installs = installResponse.items ?? [];
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load plugins.';
		} finally {
			loading = false;
		}
	}

	function installFor(slug: string) {
		return installs.find((install) => install.pluginSlug === slug);
	}

	onMount(() => {
		void load();
	});
</script>

<div class="mx-auto flex max-w-6xl flex-col gap-6">
	<PageHeader
		title="Plugins"
		description="Catalog and installed Hermes skills/connectors, matching the iOS Plugin Store surface."
		endpoints={['GET /v1/plugins/catalog', 'GET /v1/plugins/installs', 'POST /v1/plugins/installs']}
	>
		<Button variant="ghost" size="sm" class="gap-1 px-0" href="/settings">
			<ArrowLeft class="size-4" />
			Settings
		</Button>
		<Button
			variant="outline"
			size="sm"
			class="gap-1"
			onclick={() => void load()}
			disabled={loading}
		>
			<RefreshCw class="size-3.5" />
			Refresh
		</Button>
	</PageHeader>

	<StatePanel {loading} {error} empty={catalog.length === 0} onRetry={() => void load()}>
		<div class="grid gap-3 sm:grid-cols-3">
			<MetricTile label="Catalog items" value={catalog.length} />
			<MetricTile label="Installed" value={installs.length} />
			<MetricTile label="Enabled" value={enabledInstalls} />
		</div>

		<div class="grid gap-3 lg:grid-cols-2">
			{#each catalog as item (item.slug)}
				<article class="rounded-lg border border-border/70 bg-card/40 p-4">
					<div class="flex flex-wrap items-start justify-between gap-3">
						<div>
							<h2 class="font-medium">{item.name}</h2>
							<p class="text-muted-foreground text-xs">{item.publisher} · v{item.version}</p>
						</div>
						<div class="flex flex-wrap gap-2">
							<Badge variant="outline" class="capitalize">{item.category}</Badge>
							{#if installFor(item.slug)}
								<Badge variant="secondary" class="capitalize">{installFor(item.slug)?.status}</Badge
								>
							{/if}
						</div>
					</div>
					<p class="text-muted-foreground mt-3 text-sm leading-relaxed">{item.summary}</p>
					{#if item.configFields.length > 0}
						<p class="text-muted-foreground mt-3 text-xs">
							{item.configFields.length} config fields
						</p>
					{/if}
				</article>
			{/each}
		</div>
	</StatePanel>
</div>
