<script lang="ts">
	import { onMount } from 'svelte';
	import SettingsSection from '$lib/components/settings/SettingsSection.svelte';
	import { Button } from '$lib/components/ui/button';
	import { createChatPreferencesViewModel } from '$lib/settings/chat-preferences.svelte';
	import { ArrowLeft } from '@lucide/svelte';

	const vm = createChatPreferencesViewModel();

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
		<div>
			<h1 class="text-2xl font-semibold tracking-tight">Chat</h1>
			<p class="text-muted-foreground mt-1 text-sm">Conversation behavior shared across clients.</p>
		</div>
	</header>

	{#if vm.isLoading}
		<p class="text-muted-foreground text-sm">Loading…</p>
	{:else}
		<SettingsSection title="Preferences">
			<label class="flex items-center justify-between gap-4 py-2 text-sm">
				<span>Auto-expand thinking</span>
				<input
					type="checkbox"
					class="rounded"
					checked={vm.preferences.autoExpandThinking}
					onchange={(event) => void vm.set('autoExpandThinking', event.currentTarget.checked)}
				/>
			</label>
			<label class="flex items-center justify-between gap-4 py-2 text-sm">
				<span>Send on Return</span>
				<input
					type="checkbox"
					class="rounded"
					checked={vm.preferences.sendOnReturn}
					onchange={(event) => void vm.set('sendOnReturn', event.currentTarget.checked)}
				/>
			</label>
			{#if vm.isSaving}
				<p class="text-muted-foreground text-xs">Saving…</p>
			{/if}
		</SettingsSection>
	{/if}

	{#if vm.error}
		<p class="text-destructive text-sm" role="alert">{vm.error}</p>
	{/if}
</div>
