<script lang="ts">
	import { onMount } from 'svelte';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { createConnectionsViewModel } from '#lib/settings/connections.svelte.js';
	import { connectionHealthClass, connectionHealthLabel } from '#lib/settings/types.js';
	import { RefreshCcw } from '@lucide/svelte';

	const vm = createConnectionsViewModel();

	/** An event may carry only the id, which means nothing to a reader. */
	function titleFor(event: (typeof vm.events)[number]): string {
		return (
			event.connectionTitle ??
			vm.connections.find((connection) => connection.id === event.connectionID)?.title ??
			'Connection'
		);
	}

	onMount(() => {
		void vm.load();
	});
</script>

<div class="flex flex-col gap-6 pb-8">
	<div class="flex justify-end">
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

	<SettingsSection title="Latest results">
		<div class="divide-border/70 flex flex-col divide-y">
			{#each vm.connections as connection (connection.id)}
				<div class="flex items-center justify-between gap-3 py-3">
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

	<SettingsSection title="Recent events">
		{#if vm.events.length === 0}
			<p class="text-muted-foreground text-sm">No diagnostic events yet.</p>
		{:else}
			<div class="flex flex-col divide-y divide-border/70">
				{#each vm.events as event (event.id)}
					<div class="py-3">
						<div class="flex items-center justify-between gap-3">
							<p class="truncate text-sm font-medium">
								{titleFor(event)}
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
