<script lang="ts">
	import { onMount } from 'svelte';
	import SettingsSection from '$lib/components/settings/SettingsSection.svelte';
	import { Button } from '$lib/components/ui/button';
	import { createConnectionsViewModel } from '$lib/settings/connections.svelte';
	import {
		connectionHealthClass,
		connectionHealthLabel,
		connectionHealthTone,
		type ConnectionSummaryDTO
	} from '$lib/settings/types';
	import { ArrowLeft, RefreshCcw } from '@lucide/svelte';

	const vm = createConnectionsViewModel();

	onMount(() => {
		void vm.load();
	});

	function hrefFor(connection: ConnectionSummaryDTO): string | null {
		switch (connection.actionHint) {
			case 'configure_provider':
				return '/settings/intelligence';
			case 'configure_hermes':
				return '/settings/hermes';
			case 'configure_gateway':
				return '/settings/gateways';
			case 'open_server_settings':
				return '/settings/server';
			case 'view_diagnostics':
				return '/settings/diagnostics';
			default:
				return null;
		}
	}
</script>

<div class="flex flex-col gap-6 pb-8">
	<header class="flex flex-col gap-3">
		<Button variant="ghost" size="sm" class="w-fit gap-1 px-0" href="/settings">
			<ArrowLeft class="size-4" />
			Settings
		</Button>
		<div class="flex items-start justify-between gap-4">
			<div>
				<p class="lv-kicker mb-2">Vault / Connections</p>
				<h1 class="lv-display text-2xl font-semibold tracking-tight">Connections</h1>
				<p class="text-muted-foreground mt-1 text-sm">
					All account, provider, gateway, and server links.
				</p>
			</div>
			<Button
				variant="outline"
				size="sm"
				class="gap-2"
				disabled={vm.isTesting}
				onclick={() => void vm.testAll()}
			>
				<RefreshCcw class="size-4" />
				{vm.isTesting ? 'Testing' : 'Test all'}
			</Button>
		</div>
	</header>

	{#if vm.isLoading && vm.connections.length === 0}
		<p class="text-muted-foreground text-sm">Loading…</p>
	{:else}
		<SettingsSection title="Status">
			<div class="flex flex-col divide-y divide-border/70">
				{#each vm.connections as connection (connection.id)}
					{@const href = hrefFor(connection)}
					{#if href}
						<a {href} class="flex items-start gap-3 py-3 transition-colors hover:text-primary">
							<span class="lv-status-lumen mt-1 {connectionHealthTone(connection.health)}"></span>
							<div class="min-w-0 flex-1">
								<div class="flex items-center justify-between gap-3">
									<p class="truncate text-sm font-medium">{connection.title}</p>
									<span
										class="rounded-full border px-2 py-0.5 text-xs {connectionHealthClass(
											connection.health
										)}"
									>
										{connectionHealthLabel(connection.health)}
									</span>
								</div>
								{#if connection.subtitle}
									<p class="text-muted-foreground mt-1 text-xs">{connection.subtitle}</p>
								{/if}
								{#if connection.statusDetail}
									<p class="text-muted-foreground mt-1 text-xs">{connection.statusDetail}</p>
								{/if}
							</div>
						</a>
					{:else}
						<div class="flex items-start gap-3 py-3">
							<span class="lv-status-lumen mt-1 {connectionHealthTone(connection.health)}"></span>
							<div class="min-w-0 flex-1">
								<div class="flex items-center justify-between gap-3">
									<p class="truncate text-sm font-medium">{connection.title}</p>
									<span
										class="rounded-full border px-2 py-0.5 text-xs {connectionHealthClass(
											connection.health
										)}"
									>
										{connectionHealthLabel(connection.health)}
									</span>
								</div>
								{#if connection.subtitle}
									<p class="text-muted-foreground mt-1 text-xs">{connection.subtitle}</p>
								{/if}
								{#if connection.statusDetail}
									<p class="text-muted-foreground mt-1 text-xs">{connection.statusDetail}</p>
								{/if}
							</div>
						</div>
					{/if}
				{/each}
			</div>
		</SettingsSection>

		<SettingsSection title="BYOK tip">
			<p class="text-muted-foreground text-sm">
				Bringing your own keys? An <span class="text-foreground font-medium">OpenRouter</span> key
				is the easiest start — one key unlocks many models, which is best for
				<a href="/router" class="text-primary hover:underline">Auto (Smart) routing</a>. Add it
				under
				<a href="/settings/intelligence" class="text-primary hover:underline">Intelligence</a>.
			</p>
		</SettingsSection>
	{/if}

	{#if vm.error}
		<p class="text-destructive text-sm" role="alert">{vm.error}</p>
	{/if}
</div>
