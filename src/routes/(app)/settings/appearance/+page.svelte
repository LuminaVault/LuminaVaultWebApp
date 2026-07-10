<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import SettingsSection from '$lib/components/settings/SettingsSection.svelte';
	import { ArrowLeft } from '@lucide/svelte';
	import { mode, setMode } from 'mode-watcher';

	type Mode = 'dark' | 'light' | 'system';

	const options: { value: Mode; label: string }[] = [
		{ value: 'dark', label: 'Dark' },
		{ value: 'light', label: 'Light' },
		{ value: 'system', label: 'System' }
	];
</script>

<div class="flex flex-col gap-6 pb-8">
	<header class="flex flex-col gap-3">
		<Button variant="ghost" size="sm" class="w-fit gap-1 px-0" href="/settings">
			<ArrowLeft class="size-4" />
			Settings
		</Button>
		<div>
			<h1 class="text-2xl font-semibold tracking-tight">Appearance</h1>
			<p class="text-muted-foreground mt-1 text-sm">Theme mode for this browser.</p>
		</div>
	</header>

	<SettingsSection title="Theme">
		<div class="grid grid-cols-3 gap-2">
			{#each options as option (option.value)}
				<button
					type="button"
					aria-pressed={mode.current === option.value}
					class="rounded-lg border px-3 py-2 text-sm transition-colors {mode.current ===
					option.value
						? 'border-primary bg-primary/10 text-primary'
						: 'border-border text-muted-foreground hover:border-primary/40'}"
					onclick={() => setMode(option.value)}
				>
					{option.label}
				</button>
			{/each}
		</div>
	</SettingsSection>
</div>
