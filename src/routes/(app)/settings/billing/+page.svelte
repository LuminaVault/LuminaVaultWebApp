<script lang="ts">
	import { onMount } from 'svelte';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import { createBillingViewModel } from '#lib/settings/billing.svelte.js';

	const vm = createBillingViewModel();

	onMount(() => {
		void vm.load();
	});
</script>

<div class="flex flex-col gap-6 pb-8">
	<header class="flex flex-col gap-3">
		<div>
			<p class="text-muted-foreground mt-1 text-sm">
				What your account is on, and where to change it.
			</p>
		</div>
	</header>

	{#if vm.isLoading}
		<p class="text-muted-foreground text-sm">Loading…</p>
	{:else if vm.error}
		<p class="text-destructive text-sm" role="alert">{vm.error}</p>
	{:else if vm.billing}
		<SettingsSection title="Your plan">
			<div class="flex flex-col gap-2">
				<p class="text-primary text-2xl font-semibold">{vm.tierLabel}</p>
				<p class="text-muted-foreground text-sm">{vm.statusLine}</p>
				{#if vm.billing.tierExpiresAt}
					<p class="text-muted-foreground text-xs">
						Renews or expires on {new Date(vm.billing.tierExpiresAt).toLocaleDateString()}.
					</p>
				{/if}
			</div>
		</SettingsSection>

		<SettingsSection
			title="Changing your plan"
			description="Subscriptions are bought and managed through the App Store in the iOS app. There is no way to buy or cancel from the web, and nothing here charges you."
		>
			<p class="text-muted-foreground text-sm">
				Open LuminaVault on iPhone or iPad, then Settings → Subscription. Cancellation and refunds
				are handled by Apple.
			</p>
		</SettingsSection>
	{/if}
</div>
