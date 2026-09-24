<script lang="ts">
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import { mode, setMode } from 'mode-watcher';
	import { themeVariant } from '#lib/theme/theme-variant.svelte.js';
	import { themeVariants } from '#lib/theme/themes.js';

	type Mode = 'dark' | 'light' | 'system';

	const options: { value: Mode; label: string }[] = [
		{ value: 'dark', label: 'Dark' },
		{ value: 'light', label: 'Light' },
		{ value: 'system', label: 'System' }
	];
</script>

<div class="flex flex-col gap-6 pb-8">
	<header class="flex flex-col gap-3">
		<div>
			<p class="text-muted-foreground mt-1 text-sm">Theme for this browser.</p>
		</div>
	</header>

	<SettingsSection title="Mode">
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

	<SettingsSection title="Palette">
		<!-- The two axes are independent: every palette defines tokens for both
		     light and dark, so switching one never undoes the other. -->
		<div class="grid gap-2 sm:grid-cols-2">
			{#each themeVariants as theme (theme.id)}
				<button
					type="button"
					aria-pressed={themeVariant.current === theme.id}
					class="flex items-start gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors {themeVariant.current ===
					theme.id
						? 'border-primary bg-primary/10'
						: 'border-border hover:border-primary/40'}"
					onclick={() => themeVariant.set(theme.id)}
				>
					<!-- The swatch is the only honest preview of a palette that is not
					     currently applied, so it uses the literal hexes rather than
					     tokens, which would all resolve to the active theme. -->
					<span
						class="border-border/60 mt-0.5 size-5 shrink-0 rounded-full border"
						style="background: linear-gradient(135deg, {theme.swatch[0]} 0 50%, {theme
							.swatch[1]} 50% 100%)"
						aria-hidden="true"
					></span>
					<span class="min-w-0">
						<span
							class="block text-sm {themeVariant.current === theme.id
								? 'text-primary'
								: 'text-foreground'}">{theme.label}</span
						>
						<span class="text-muted-foreground block text-xs">{theme.description}</span>
					</span>
				</button>
			{/each}
		</div>
	</SettingsSection>
</div>
