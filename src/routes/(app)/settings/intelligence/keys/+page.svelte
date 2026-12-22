<script lang="ts">
	// Credentials and per-model routing. Only meaningful in bring-your-own-keys
	// mode, so in Managed mode this says so rather than showing a dead form.
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { createLlmPreferencesViewModel } from '#lib/settings/llm-preferences.svelte.js';
	import { providerChoices } from '#lib/settings/types.js';
	import { toast } from 'svelte-sonner';

	const vm = createLlmPreferencesViewModel();

	onMount(() => {
		void vm.load();
	});

	async function save() {
		const ok = await vm.save();
		if (ok) toast.success('Model settings saved.');
	}
</script>

{#if vm.isLoading}
	<p class="text-muted-foreground text-sm">Loading…</p>
{:else if vm.mode === 'managed'}
	<SettingsSection
		title="Managed brain"
		description="LuminaVault runs the model for you, so there is no key to add."
	>
		<p class="text-muted-foreground text-sm">
			Switch to bring-your-own-keys on

			<a href={resolve('settings/intelligence')} class="text-primary hover:underline">Brain</a>

			to choose your own provider and model.
		</p>
	</SettingsSection>
{:else}
	<SettingsSection
		title="Primary model"
		description="Chat stays blocked until you add a provider key or switch back to Managed mode."
	>
		<div class="flex flex-col gap-3">
			<label class="text-sm font-medium" for="provider">Provider</label>
			<select
				id="provider"
				class="border-input bg-background rounded-lg border px-3 py-2 text-sm"
				value={vm.primaryProvider}
				onchange={(e) => vm.setProvider(e.currentTarget.value as typeof vm.primaryProvider)}
			>
				{#each providerChoices(vm.primaryProvider) as provider (provider.id)}
					<option value={provider.id}>{provider.label}</option>
				{/each}
			</select>

			<label class="text-sm font-medium" for="model">Model</label>
			{#if vm.modelsLoading}
				<p class="text-muted-foreground text-xs">Loading models…</p>
			{:else if vm.modelOptions.length > 0}
				<select
					id="model"
					class="border-input bg-background rounded-lg border px-3 py-2 text-sm"
					value={vm.primaryModel}
					onchange={(e) => vm.setPrimaryModel(e.currentTarget.value)}
				>
					{#each vm.modelOptions as model (model.id)}
						<option value={model.id}>{model.label}</option>
					{/each}
				</select>
			{:else}
				<Input
					id="model"
					bind:value={vm.primaryModel}
					oninput={() => vm.markDirty()}
					placeholder="model-id"
				/>
			{/if}

			{#if vm.needsHostURL}
				<label class="text-sm font-medium" for="base-url">Base URL</label>
				<p class="text-muted-foreground text-xs">
					{vm.primaryProvider === 'custom'
						? 'Any OpenAI-compatible endpoint (Groq, Together, NIM, vLLM, LiteLLM). Enter the base up to /v1.'
						: 'Reachable Ollama host, for example http://127.0.0.1:11434.'}
				</p>
				<Input
					id="base-url"
					bind:value={vm.baseUrlInput}
					oninput={() => vm.markDirty()}
					placeholder={vm.primaryProvider === 'custom'
						? 'https://integrate.api.nvidia.com'
						: 'http://127.0.0.1:11434'}
					autocomplete="off"
				/>
			{/if}

			{#if vm.needsApiKey}
				<label class="text-sm font-medium" for="api-key">
					{vm.apiKeyOptional ? 'API key (optional)' : 'API key'}
				</label>
				<p class="text-muted-foreground text-xs">
					{vm.apiKeyOptional
						? 'Add a key if the endpoint requires one. You can save the URL first and test after.'
						: 'You can save model settings first, but chat requires a key unless you use Managed mode.'}
				</p>
				<Input
					id="api-key"
					type="password"
					bind:value={vm.apiKeyInput}
					oninput={() => vm.markDirty()}
					autocomplete="off"
				/>
			{/if}

			<div class="flex gap-2">
				<Button variant="outline" disabled={vm.isTesting} onclick={() => void vm.testConnection()}>
					{vm.isTesting ? 'Testing…' : 'Test connection'}
				</Button>
			</div>
			{#if vm.testMessage}
				<p class="text-sm">{vm.testMessage}</p>
			{/if}
		</div>
	</SettingsSection>

	<SettingsSection
		title="Fallback chain"
		description="Optional backup routes if the primary fails."
	>
		<div class="flex flex-col gap-3">
			{#each vm.fallbackChain as row, index (index)}
				<div class="flex flex-wrap items-end gap-2">
					<select
						class="border-input bg-background rounded-lg border px-3 py-2 text-sm"
						aria-label="Fallback provider {index + 1}"
						value={row.provider}
						onchange={(e) =>
							vm.updateFallback(index, {
								provider: e.currentTarget.value as typeof row.provider
							})}
					>
						{#each providerChoices(row.provider) as provider (provider.id)}
							<option value={provider.id}>{provider.label}</option>
						{/each}
					</select>
					<Input
						class="min-w-[12rem] flex-1"
						aria-label="Fallback model {index + 1}"
						value={row.model}
						oninput={(e) => vm.updateFallback(index, { model: e.currentTarget.value })}
						placeholder="fallback model"
					/>
					<Button variant="ghost" size="sm" onclick={() => vm.removeFallback(index)}>Remove</Button>
				</div>
			{/each}
			<Button variant="outline" size="sm" class="w-fit" onclick={() => vm.addFallback()}>
				Add fallback
			</Button>
		</div>
	</SettingsSection>

	{#if vm.error}
		<p class="text-destructive text-sm" role="alert">{vm.error}</p>
	{/if}

	<Button class="w-fit" disabled={!vm.canSave} onclick={() => void save()}>
		{vm.isSaving ? 'Saving…' : 'Save model settings'}
	</Button>
{/if}
