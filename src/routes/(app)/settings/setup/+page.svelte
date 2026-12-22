<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/ui/button/index.js';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import { SETUP_PRESETS, setupPrompt, type SetupPreset } from '#lib/settings/setup-prompts.js';
	import { guidedStart } from '#lib/onboarding/guided-start.svelte.js';
	import { SHIPPED } from '#lib/shipped-features.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { toast } from 'svelte-sonner';

	let preset = $state<SetupPreset>('claude');
	let custom = $state('');
	const prompt = $derived(setupPrompt(preset, custom));

	async function copyPrompt() {
		try {
			await navigator.clipboard.writeText(prompt);
			toast.success('Prompt copied.');
		} catch {
			toast.error('Could not copy the prompt.');
		}
	}

	/**
	 * Clears the dismissal and sends the user where the card lives. An account
	 * that already finished the loop gets the completed card back for this
	 * session only — nothing persists a way to re-enter a finished wizard.
	 */
	async function showMeAround() {
		await guidedStart(session.api, session.activeVaultId).reopen('settings');
		await goto(resolve('home'));
	}

	async function sendToLumina() {
		const params = new URLSearchParams({ setup: preset, prompt });
		await goto(resolve(`chat?${params.toString()}`));
	}
</script>

<div class="flex flex-col gap-6 pb-8">
	{#if SHIPPED.hermesAgents}
		<header class="flex flex-col gap-3">
			<div>
				<p class="mt-1 text-sm text-muted-foreground">
					Copy a setup prompt or send it to chat. Lumina configures Claude, Codex, Hermes, or
					anything else you describe. To let those agents search this vault from your laptop, create
					a key in

					<a class="text-primary underline" href={resolve('settings/agent-connections')}
						>Connect your AI assistant</a
					>

					.
				</p>
			</div>
		</header>
	{/if}

	<SettingsSection
		title="Get started with Hermie"
		description="Replay the three-step tour on Home: save a memory, let Hermie learn it, ask about it."
	>
		<Button variant="outline" onclick={() => void showMeAround()}>Show me around</Button>
	</SettingsSection>

	{#if SHIPPED.hermesAgents}
		<SettingsSection title="What should Lumina set up?">
			<div class="flex flex-wrap gap-2">
				{#each SETUP_PRESETS as option (option.id)}
					<button
						type="button"
						class="rounded-full border px-4 py-2 text-sm transition-colors {preset === option.id
							? 'border-primary bg-primary/10 text-primary'
							: 'border-border text-muted-foreground hover:border-primary/40'}"
						onclick={() => (preset = option.id)}>{option.label}</button
					>
				{/each}
			</div>
			{#if preset === 'anything'}
				<label class="mt-4 block text-sm font-medium" for="setup-anything">Describe the setup</label
				>
				<textarea
					id="setup-anything"
					class="mt-2 min-h-24 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
					placeholder="Install Higgsfield so I can generate images from chat."
					bind:value={custom}></textarea>
			{/if}
		</SettingsSection>

		<SettingsSection
			title="Prompt"
			description="Review this before sending. It will not run automatically."
		>
			<pre
				class="max-h-72 overflow-auto rounded-lg border border-border bg-muted/30 p-4 text-xs leading-5 whitespace-pre-wrap">{prompt}</pre>
			<div class="mt-4 flex flex-wrap gap-2">
				<Button onclick={() => void sendToLumina()}>Send to Lumina</Button>

				<Button variant="outline" onclick={() => void copyPrompt()}>Copy prompt</Button>

				<Button variant="ghost" href={resolve('settings/intelligence')}>Configure manually</Button>
			</div>
		</SettingsSection>
	{/if}
</div>
