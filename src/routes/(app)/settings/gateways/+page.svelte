<script lang="ts">
	import { onMount } from 'svelte';
	import SettingsSection from '$lib/components/settings/SettingsSection.svelte';
	import { Button } from '$lib/components/ui/button';
	import { createGatewaysListViewModel } from '$lib/settings/gateways.svelte';
	import { gatewayStatusClass, gatewayStatusLabel } from '$lib/settings/types';
	import { ArrowLeft } from '@lucide/svelte';

	const vm = createGatewaysListViewModel();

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
		<div class="flex flex-wrap items-end justify-between gap-3">
			<div>
				<p class="lv-kicker mb-2">Gateways / Everywhere you talk</p>
				<h1 class="lv-display text-2xl font-semibold tracking-tight">Messaging Gateways</h1>
				<p class="text-muted-foreground mt-1 text-sm">
					Telegram, Discord, Slack, WhatsApp, and more.
				</p>
			</div>
			<Button variant="outline" href="/settings/gateways/apply">Apply to Hermes</Button>
		</div>
	</header>

	{#if vm.isLoading}
		<p class="text-muted-foreground text-sm">Loading…</p>
	{:else if vm.error}
		<p class="text-destructive text-sm" role="alert">{vm.error}</p>
	{:else}
		<SettingsSection title="Status">
			<div class="grid grid-cols-4 gap-2 text-center text-sm">
				<div>
					<p class="flex items-center justify-center gap-2 text-lg font-semibold text-primary">
						<span class="lv-status-lumen scale-75" aria-hidden="true"></span>{vm.summary.verified}
					</p>
					<p class="text-muted-foreground text-xs">Verified</p>
				</div>
				<div>
					<p class="flex items-center justify-center gap-2 text-lg font-semibold">
						<span class="lv-status-lumen text-muted-foreground scale-75" aria-hidden="true"
						></span>{vm.summary.configured}
					</p>
					<p class="text-muted-foreground text-xs">Configured</p>
				</div>
				<div>
					<p class="flex items-center justify-center gap-2 text-lg font-semibold text-destructive">
						<span class="lv-status-lumen scale-75" aria-hidden="true"></span>{vm.summary.errored}
					</p>
					<p class="text-muted-foreground text-xs">Error</p>
				</div>
				<div>
					<p class="text-lg font-semibold">{vm.summary.off}</p>
					<p class="text-muted-foreground text-xs">Off</p>
				</div>
			</div>
		</SettingsSection>

		<div class="flex flex-col gap-2">
			{#each vm.items as entry (entry.id)}
				<a
					href={entry.id === 'whatsapp' && entry.pairingKind === 'whatsappQR'
						? '/settings/gateways/whatsapp'
						: `/settings/gateways/${entry.id}`}
					class="lv-sigil-frame bg-card/40 hover:border-primary/30 flex items-center gap-3 px-4 py-3 transition-colors"
				>
					<div class="min-w-0 flex-1">
						<p class="font-medium">{entry.displayName}</p>
						<p class="text-muted-foreground truncate text-sm">{entry.description}</p>
					</div>
					<span class="rounded-full border px-2 py-0.5 text-xs {gatewayStatusClass(entry.status)}">
						{gatewayStatusLabel(entry.status)}
					</span>
				</a>
			{/each}
		</div>

		<p class="text-muted-foreground text-xs leading-relaxed">
			Hermes runs the actual gateway processes on your host. LuminaVault stores the config encrypted
			and surfaces the CLI command to apply it.
		</p>
	{/if}
</div>
