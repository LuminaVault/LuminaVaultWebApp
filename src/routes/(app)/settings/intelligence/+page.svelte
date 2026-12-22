<script lang="ts">
	// Which brain answers you, and where it runs. Credentials and per-model
	// routing live on the Keys & models tab.
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import { createLlmPreferencesViewModel } from '#lib/settings/llm-preferences.svelte.js';
	import { HybridSettingsViewModel } from '#lib/chat/hybrid-settings.svelte.js';
	import { SHIPPED } from '#lib/shipped-features.js';
	import { toast } from 'svelte-sonner';

	const vm = createLlmPreferencesViewModel();
	const hybrid = new HybridSettingsViewModel();

	onMount(() => {
		void vm.load();
		void hybrid.load();
	});

	async function save() {
		const ok = await vm.save();
		if (ok) toast.success('Intelligence preferences saved.');
	}

	async function saveHybrid() {
		if (await hybrid.save()) toast.success('Hybrid execution settings saved.');
	}
</script>

{#if vm.isLoading}
	<p class="text-muted-foreground text-sm">Loading…</p>
{:else}
	<SettingsSection title="Currently powering you" description={vm.poweringLabel} />

	<SettingsSection title="Brain mode">
		<div class="flex flex-wrap gap-2">
			{#each ['managed', 'byok'] as option (option)}
				<button
					type="button"
					aria-pressed={vm.mode === option}
					class="min-h-11 rounded-full border px-4 py-2 text-sm transition-colors {vm.mode ===
					option
						? 'border-primary bg-primary/10 text-primary'
						: 'border-border text-muted-foreground hover:border-primary/40'}"
					onclick={() => vm.setMode(option as 'managed' | 'byok')}
				>
					{option === 'managed' ? 'Managed' : 'Bring your own keys'}
				</button>
			{/each}
		</div>
		{#if SHIPPED.modelRouter}
			<p class="text-muted-foreground mt-3 text-xs">
				Either mode works with

				<a href={resolve('router')} class="text-primary hover:underline">Auto (Smart) routing</a>

				— it picks the smallest sufficient model per request, so easy turns stay fast and cheap
				while hard ones get the strongest brain.
			</p>
		{:else}
			<p class="text-muted-foreground mt-3 text-xs">
				Managed runs on Claude, by Anthropic, with nothing to set up. With your own key, chat uses
				the provider and model you pick: Anthropic, OpenAI or Google Gemini.
			</p>
		{/if}
	</SettingsSection>

	<SettingsSection
		title="Hybrid execution"
		description="Keep prompts private with a local model, prefer local execution, or use cloud quality first."
	>
		<div class="flex flex-col gap-3">
			<label class="text-sm font-medium" for="hybrid-profile">Execution profile</label>
			<select
				id="hybrid-profile"
				class="border-input bg-background rounded-lg border px-3 py-2 text-sm"
				bind:value={hybrid.profile}
			>
				<option value="private">Private — local only</option>
				<option value="balanced">Balanced — local preferred</option>
				<option value="quality">Quality — cloud preferred</option>
			</select>

			<div class="flex items-start justify-between gap-3">
				<div class="text-sm">
					<label class="font-medium" for="local-fallback">Allow local fallback</label>
					<span class="text-muted-foreground block"
						>Use the local model when Quality mode cannot reach cloud.</span
					>
				</div>
				<Switch
					id="local-fallback"
					bind:checked={hybrid.localFallbackEnabled}
					disabled={hybrid.profile !== 'quality'}
				/>
			</div>

			<div class="flex items-start justify-between gap-3">
				<div class="text-sm">
					<label class="font-medium" for="cloud-fallback">Allow cloud fallback</label>
					<span class="text-muted-foreground block"
						>Use cloud when Balanced mode cannot complete the turn locally.</span
					>
				</div>
				<Switch
					id="cloud-fallback"
					bind:checked={hybrid.cloudFallbackEnabled}
					disabled={hybrid.profile !== 'balanced'}
				/>
			</div>

			<div class="flex items-start justify-between gap-3">
				<div class="text-sm">
					<label class="font-medium" for="sync-local">Sync local conversations</label>
					<span class="text-muted-foreground block"
						>Turn off to keep locally generated turns in this browser only.</span
					>
				</div>
				<Switch
					id="sync-local"
					bind:checked={hybrid.syncLocalConversations}
					disabled={hybrid.profile === 'private'}
				/>
			</div>

			<label class="text-sm font-medium" for="local-kind">Local server</label>
			<select
				id="local-kind"
				class="border-input bg-background rounded-lg border px-3 py-2 text-sm"
				bind:value={hybrid.kind}
			>
				<option value="ollama">Ollama</option>
				<option value="lm_studio">LM Studio</option>
				<option value="mlx_server">MLX server</option>
				<option value="openai_compatible">OpenAI-compatible</option>
			</select>

			<label class="text-sm font-medium" for="local-url">Endpoint URL</label>
			<Input id="local-url" bind:value={hybrid.baseUrl} placeholder="http://127.0.0.1:11434" />

			<label class="text-sm font-medium" for="local-model">Model</label>
			<Input id="local-model" bind:value={hybrid.model} placeholder="qwen3:0.6b" />

			<label class="text-sm font-medium" for="local-key">Endpoint API key (optional)</label>
			<Input id="local-key" type="password" bind:value={hybrid.apiKey} autocomplete="off" />

			<div class="flex flex-wrap gap-2">
				<Button variant="outline" disabled={hybrid.isTesting} onclick={() => void hybrid.test()}>
					{hybrid.isTesting ? 'Testing…' : 'Test local model'}
				</Button>
				<Button disabled={hybrid.isSaving || !hybrid.endpoint} onclick={() => void saveHybrid()}>
					{hybrid.isSaving ? 'Saving…' : 'Save hybrid settings'}
				</Button>
			</div>
			{#if hybrid.status}
				<p class="text-muted-foreground text-sm">{hybrid.status}</p>
			{/if}
			{#if hybrid.error}
				<p class="text-destructive text-sm" role="alert">{hybrid.error}</p>
			{/if}
		</div>
	</SettingsSection>

	{#if vm.mode === 'byok'}
		<p class="text-muted-foreground text-sm">
			Add your provider key and pick a model on

			<a href={resolve('settings/intelligence/keys')} class="text-primary hover:underline"
				>Keys & models</a
			>

			.
		</p>
	{/if}

	{#if vm.error}
		<p class="text-destructive text-sm" role="alert">{vm.error}</p>
	{/if}

	<Button class="w-fit" disabled={!vm.canSave} onclick={() => void save()}>
		{vm.isSaving ? 'Saving…' : 'Save preferences'}
	</Button>
{/if}
