<script lang="ts">
	import { setPageTitle } from '#lib/navigation/page-chrome.svelte.js';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { createGatewayDetailViewModel } from '#lib/settings/gateways.svelte.js';
	import { formatRelativeTime } from '#lib/dashboard/format.js';
	import { gatewayStatusClass, gatewayStatusLabel } from '#lib/settings/types.js';
	import { toast } from 'svelte-sonner';
	import { ArrowLeft } from '@lucide/svelte';

	const gatewayId = $derived(page.params.id ?? '');

	let vm = $state<ReturnType<typeof createGatewayDetailViewModel> | null>(null);

	$effect(() => {
		if (!gatewayId) return;
		if (gatewayId === 'whatsapp') {
			void goto(resolve('settings/gateways/whatsapp'));
			return;
		}
		vm = createGatewayDetailViewModel(gatewayId);
		void vm.load();
	});

	async function save() {
		const instance = vm;
		if (!instance) return;
		const ok = await instance.save();
		if (ok) toast.success('Gateway saved.');
	}

	setPageTitle(() => vm?.entry?.displayName ?? gatewayId);
</script>

{#if vm}
	{@const detail = vm}
	<div class="flex flex-col gap-6 pb-8">
		<header class="flex flex-col gap-3">
			<Button variant="ghost" size="sm" class="w-fit gap-1 px-0" href={resolve('settings/gateways')}
				><ArrowLeft class="size-4" />Gateways</Button
			>

			<div>
				{#if detail.entry}
					<p class="text-muted-foreground mt-1 text-sm">{detail.entry.description}</p>
				{/if}
			</div>
		</header>

		{#if detail.isLoading}
			<p class="text-muted-foreground text-sm">Loading…</p>
		{:else if detail.entry}
			{@const entry = detail.entry}
			<SettingsSection title="Status">
				<div class="flex flex-wrap items-center gap-2 text-sm">
					<span class="rounded-full border px-2 py-0.5 text-xs {gatewayStatusClass(entry.status)}">
						{gatewayStatusLabel(entry.status)}
					</span>
					{#if entry.verifiedAt}
						<span class="text-muted-foreground"
							>Verified {formatRelativeTime(entry.verifiedAt)}</span
						>
					{/if}
				</div>
			</SettingsSection>

			<SettingsSection title="Configuration">
				<div class="flex flex-col gap-4">
					{#each entry.requiredFields as field (field.key)}
						<div class="flex flex-col gap-2">
							<label class="text-sm font-medium" for={field.key}>{field.label}</label>
							<Input
								id={field.key}
								type={field.kind === 'secret' ? 'password' : field.kind === 'url' ? 'url' : 'text'}
								value={detail.values[field.key] ?? ''}
								oninput={(e) => detail.setField(field.key, e.currentTarget.value)}
								placeholder={field.placeholder ?? ''}
								autocomplete="off"
							/>
						</div>
					{/each}
				</div>
			</SettingsSection>

			<div class="flex flex-wrap gap-2">
				<Button disabled={detail.isSaving} onclick={() => void save()}>
					{detail.isSaving ? 'Saving…' : 'Save'}
				</Button>
				<Button variant="outline" disabled={detail.isTesting} onclick={() => void detail.test()}>
					{detail.isTesting ? 'Testing…' : 'Test'}
				</Button>
				{#if entry.hasConfig}
					<Button
						variant="destructive"
						disabled={detail.isDeleting}
						onclick={() => void detail.disconnect()}
					>
						Disconnect
					</Button>
				{/if}
			</div>

			{#if detail.statusMessage}
				<p class="text-sm">{detail.statusMessage}</p>
			{/if}
			{#if detail.error}
				<p class="text-destructive text-sm" role="alert">{detail.error}</p>
			{/if}
		{/if}
	</div>
{/if}
