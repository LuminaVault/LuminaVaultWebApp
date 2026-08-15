<script lang="ts">
	import { onMount } from 'svelte';
	import SettingsSection from '$lib/components/settings/SettingsSection.svelte';
	import { Button } from '$lib/components/ui/button';
	import { createConnectionsViewModel } from '$lib/settings/connections.svelte';
	import { connectionHealthClass, connectionHealthLabel } from '$lib/settings/types';
	import { ArrowLeft, RefreshCcw } from '@lucide/svelte';

	const vm = createConnectionsViewModel();

	onMount(() => {
		void vm.load();
	});
</script>

<div class="flex flex-col gap-6 pb-8">
	<header class="flex flex-col gap-3">
		<Button variant="ghost" size="sm" class="w-fit gap-1 px-0" href="/settings">
			<ArrowLeft class="size-4" />
			Settings
		</Button>
		<div class="flex items-start justify-between gap-4">
			<div>
				<h1 class="text-2xl font-semibold tracking-tight">Diagnostics</h1>
				<p class="text-muted-foreground mt-1 text-sm">
					Run connection checks and inspect recent failures.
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

	<SettingsSection title="Latest Results">
		<div class="grid gap-2">
			{#each vm.connections as connection (connection.id)}
				<div
					class="border-border/70 flex items-center justify-between gap-3 rounded-lg border px-3 py-2"
				>
					<div class="min-w-0">
						<p class="truncate text-sm font-medium">{connection.title}</p>
						{#if connection.statusDetail}
							<p class="text-muted-foreground truncate text-xs">{connection.statusDetail}</p>
						{/if}
					</div>
					<span
						class="shrink-0 rounded-full border px-2 py-0.5 text-xs {connectionHealthClass(
							connection.health
						)}"
					>
						{connectionHealthLabel(connection.health)}
					</span>
				</div>
			{/each}
		</div>
	</SettingsSection>

	<SettingsSection title="Recent Events">
		{#if vm.events.length === 0}
			<p class="text-muted-foreground text-sm">No diagnostic events yet.</p>
		{:else}
			<div class="flex flex-col divide-y divide-border/70">
				{#each vm.events as event (event.id)}
					<div class="py-3">
						<div class="flex items-center justify-between gap-3">
							<p class="truncate text-sm font-medium">
								{event.connectionTitle ?? event.connectionID ?? 'Connection'}
							</p>
							<span class="text-muted-foreground text-xs"
								>{new Date(event.occurredAt).toLocaleString()}</span
							>
						</div>
						<p class="text-muted-foreground mt-1 text-xs">{event.message}</p>
					</div>
				{/each}
			</div>
		{/if}
	</SettingsSection>

	{#if vm.error}
		<p class="text-destructive text-sm" role="alert">{vm.error}</p>
	{/if}
</div>
