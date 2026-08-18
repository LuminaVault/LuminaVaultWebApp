<script lang="ts">
	import { goto } from '$app/navigation';
	import { Button } from '$lib/components/ui/button';
	import SettingsSection from '$lib/components/settings/SettingsSection.svelte';
	import { SETUP_PRESETS, setupPrompt, type SetupPreset } from '$lib/settings/setup-prompts';
	import { toast } from 'svelte-sonner';
	import { ArrowLeft } from '@lucide/svelte';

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

	async function sendToLumina() {
		const params = new URLSearchParams({ setup: preset, prompt });
		await goto(`/chat?${params.toString()}`);
	}
</script>

<div class="flex flex-col gap-6 pb-8">
	<header class="flex flex-col gap-3">
		<Button variant="ghost" size="sm" class="w-fit gap-1 px-0 md:hidden" href="/settings">
			<ArrowLeft class="size-4" />
			Settings
		</Button>
		<div>
			<p class="lv-kicker mb-2">Ask the agent</p>
			<h1 class="lv-display text-2xl font-semibold tracking-tight">Setup with Lumina</h1>
			<p class="text-muted-foreground mt-1 text-sm">
				Copy a setup prompt or send it to chat. Lumina configures Claude, Codex, Hermes, or anything
				else you describe. To let those agents search this vault from your laptop, create a key in
				<a class="text-primary underline" href="/settings/agent-connections">Agent connections</a>.
			</p>
		</div>
	</header>

	<SettingsSection title="What should Lumina set up?">
		<div class="flex flex-wrap gap-2">
			{#each SETUP_PRESETS as option (option.id)}
				<button
					type="button"
					class="rounded-full border px-4 py-2 text-sm transition-colors {preset === option.id
						? 'border-primary bg-primary/10 text-primary'
						: 'border-border text-muted-foreground hover:border-primary/40'}"
					onclick={() => (preset = option.id)}
				>
					{option.label}
				</button>
			{/each}
		</div>
		{#if preset === 'anything'}
			<label class="mt-4 block text-sm font-medium" for="setup-anything">Describe the setup</label>
			<textarea
				id="setup-anything"
				class="border-border bg-background mt-2 min-h-24 w-full rounded-lg border px-3 py-2 text-sm"
				placeholder="Install Higgsfield so I can generate images from chat."
				bind:value={custom}></textarea>
		{/if}
	</SettingsSection>

	<SettingsSection
		title="Prompt"
		description="Review this before sending. It will not run automatically."
	>
		<pre
			class="border-border bg-muted/30 max-h-72 overflow-auto rounded-lg border p-4 text-xs leading-5 whitespace-pre-wrap">{prompt}</pre>
		<div class="mt-4 flex flex-wrap gap-2">
			<Button onclick={() => void sendToLumina()}>Send to Lumina</Button>
			<Button variant="outline" onclick={() => void copyPrompt()}>Copy prompt</Button>
			<Button variant="ghost" href="/settings/intelligence">Configure manually</Button>
		</div>
	</SettingsSection>
</div>
