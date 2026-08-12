<script lang="ts">
	import { onMount } from 'svelte';
	import SettingsSection from '$lib/components/settings/SettingsSection.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { createLlmPreferencesViewModel } from '$lib/settings/llm-preferences.svelte';
	import { PROVIDER_OPTIONS } from '$lib/settings/types';
	import { toast } from 'svelte-sonner';
	import { ArrowLeft } from '@lucide/svelte';
	import { HybridSettingsViewModel } from '$lib/chat/hybrid-settings.svelte';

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

<div class="flex flex-col gap-6 pb-8">
	<header class="flex flex-col gap-3">
		<Button variant="ghost" size="sm" class="w-fit gap-1 px-0" href="/settings">
			<ArrowLeft class="size-4" />
			Settings
		</Button>
		<div>
			<p class="lv-kicker mb-2">Your keys / Your models</p>
			<h1 class="lv-display text-2xl font-semibold tracking-tight">Intelligence</h1>
			<p class="text-muted-foreground mt-1 text-sm">
				Choose managed LuminaVault brain or BYOK routing.
			</p>
		</div>
	</header>

	{#if vm.isLoading}
		<p class="text-muted-foreground text-sm">Loading…</p>
	{:else}
		<SettingsSection title="Currently powering you" description={vm.poweringLabel} />

		<SettingsSection title="Brain mode">
			<div class="flex flex-wrap gap-2">
				{#each ['managed', 'byok'] as option (option)}
					<button
						type="button"
						class="rounded-full border px-4 py-2 text-sm capitalize transition-colors {vm.mode ===
						option
							? 'border-primary bg-primary/10 text-primary'
							: 'border-border text-muted-foreground hover:border-primary/40'}"
						onclick={() => vm.setMode(option as 'managed' | 'byok')}
					>
						{option === 'managed' ? 'Managed' : 'Bring your own keys'}
					</button>
				{/each}
			</div>
			<p class="text-muted-foreground mt-3 text-xs">
				Either mode works with <a href="/router" class="text-primary hover:underline"
					>Auto (Smart) routing</a
				> — it picks the smallest sufficient model per request, so easy turns stay fast and cheap while
				hard ones get the strongest brain.
			</p>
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

				<label class="flex items-start gap-3 text-sm">
					<input
						type="checkbox"
						class="mt-0.5 size-4"
						bind:checked={hybrid.localFallbackEnabled}
						disabled={hybrid.profile !== 'quality'}
					/>
					<span>
						<span class="font-medium">Allow local fallback</span>
						<span class="text-muted-foreground block"
							>Use the local model when Quality mode cannot reach cloud.</span
						>
					</span>
				</label>

				<label class="flex items-start gap-3 text-sm">
					<input
						type="checkbox"
						class="mt-0.5 size-4"
						bind:checked={hybrid.cloudFallbackEnabled}
						disabled={hybrid.profile !== 'balanced'}
					/>
					<span>
						<span class="font-medium">Allow cloud fallback</span>
						<span class="text-muted-foreground block"
							>Use cloud when Balanced mode cannot complete the turn locally.</span
						>
					</span>
				</label>

				<label class="flex items-start gap-3 text-sm">
					<input
						type="checkbox"
						class="mt-0.5 size-4"
						bind:checked={hybrid.syncLocalConversations}
						disabled={hybrid.profile === 'private'}
					/>
					<span>
						<span class="font-medium">Sync local conversations</span>
						<span class="text-muted-foreground block"
							>Disable to keep locally generated turns only in this browser.</span
						>
					</span>
				</label>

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
						{#each PROVIDER_OPTIONS as provider (provider.id)}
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
						<Button
							variant="outline"
							disabled={vm.isTesting}
							onclick={() => void vm.testConnection()}
						>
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
								value={row.provider}
								onchange={(e) =>
									vm.updateFallback(index, {
										provider: e.currentTarget.value as typeof row.provider
									})}
							>
								{#each PROVIDER_OPTIONS as provider (provider.id)}
									<option value={provider.id}>{provider.label}</option>
								{/each}
							</select>
							<Input
								class="min-w-[12rem] flex-1"
								value={row.model}
								oninput={(e) => vm.updateFallback(index, { model: e.currentTarget.value })}
								placeholder="fallback model"
							/>
							<Button variant="ghost" size="sm" onclick={() => vm.removeFallback(index)}
								>Remove</Button
							>
						</div>
					{/each}
					<Button variant="outline" size="sm" class="w-fit" onclick={() => vm.addFallback()}>
						Add fallback
					</Button>
				</div>
			</SettingsSection>
		{/if}

		{#if vm.error}
			<p class="text-destructive text-sm" role="alert">{vm.error}</p>
		{/if}

		<Button disabled={!vm.canSave} onclick={() => void save()}>
			{vm.isSaving ? 'Saving…' : 'Save preferences'}
		</Button>
	{/if}
</div>
