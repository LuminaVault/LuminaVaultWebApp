<script lang="ts">
	import { onMount } from 'svelte';
	import SettingsSection from '$lib/components/settings/SettingsSection.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Switch } from '$lib/components/ui/switch';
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
			<div class="flex min-h-11 items-center justify-between gap-4 py-2 text-sm">
				<label id="auto-expand-thinking-label" for="auto-expand-thinking">
					Auto-expand thinking
				</label>
				<Switch
					id="auto-expand-thinking"
					aria-labelledby="auto-expand-thinking-label"
					checked={vm.preferences.autoExpandThinking}
					disabled={vm.isSaving}
					onCheckedChange={(value) => void vm.set('autoExpandThinking', value)}
				/>
			</div>
			<div class="flex min-h-11 items-center justify-between gap-4 py-2 text-sm">
				<label id="send-on-return-label" for="send-on-return">Send on Return</label>
				<Switch
					id="send-on-return"
					aria-labelledby="send-on-return-label"
					checked={vm.preferences.sendOnReturn}
					disabled={vm.isSaving}
					onCheckedChange={(value) => void vm.set('sendOnReturn', value)}
				/>
			</div>
			{#if vm.isSaving}
				<p class="text-muted-foreground text-xs" aria-live="polite">Saving…</p>
			{/if}
		</SettingsSection>
	{/if}

	{#if vm.error}
		<p class="text-destructive text-sm" role="alert">{vm.error}</p>
	{/if}
</div>
