<script lang="ts">
	// The front door for a BYO Hermes: the dashboard URL and its static bearer.
	// Mounted directly above `MirrorStatusCard` under Settings › Hermes, because
	// nothing that card offers works until this pair is stored — the two read as
	// one flow, "link it" then "here is what it mirrors".
	//
	// The token field is write-only in the strict sense: it is never populated
	// from the server (no read endpoint returns it), the view model empties it
	// as soon as the request settles, and "saved" is conveyed by naming the host
	// that was linked rather than by echoing anything secret.
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import {
		createHermesDashboardViewModel,
		type HermesDashboardViewModel
	} from '#lib/settings/hermes-dashboard.svelte.js';

	let {
		vm = createHermesDashboardViewModel(),
		onLinked
	}: {
		vm?: HermesDashboardViewModel;
		/** Fired after a save the dashboard accepted, so the mirror can refresh. */
		onLinked?: () => void;
	} = $props();

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		await vm.save();
		if (vm.outcome?.tone === 'success') onLinked?.();
	}
</script>

<SettingsSection
	title="Hermes dashboard"
	description="Optional. Listing skills and jobs uses the gateway you already connected. Link the dashboard only if you want skill toggles, vault import, or previews of files that live on the VPS disk."
>
	<form class="flex flex-col gap-4" onsubmit={submit} data-testid="dashboard-link-form">
		<p class="text-muted-foreground text-sm">
			Hermes accepts a static token only when the dashboard listens on
			<span class="font-mono">127.0.0.1</span>. Bind it there and publish it through your own TLS
			reverse proxy or tunnel — then paste that public URL here. A dashboard bound to any other
			address offers the sign-in page instead, and there is no token that will get past it.
		</p>

		<div class="flex flex-col gap-1">
			<label class="text-sm font-medium" for="hermes-dashboard-url">Dashboard URL</label>
			<Input
				id="hermes-dashboard-url"
				bind:value={vm.urlInput}
				oninput={() => vm.dismissOutcome()}
				placeholder="https://hermes.yourdomain.com"
				autocomplete="off"
				spellcheck={false}
				disabled={vm.saving}
				aria-invalid={vm.urlError ? 'true' : undefined}
				aria-describedby={vm.urlError ? 'hermes-dashboard-url-error' : undefined}
			/>
			{#if vm.urlError}
				<p class="text-destructive text-xs" id="hermes-dashboard-url-error" role="alert">
					{vm.urlError}
				</p>
			{/if}
			{#each vm.urlWarnings as warning (warning.kind)}
				<p class="text-warning text-xs" role="status">{warning.message}</p>
			{/each}
		</div>

		<div class="flex flex-col gap-1">
			<label class="text-sm font-medium" for="hermes-dashboard-token">Dashboard token</label>
			<Input
				id="hermes-dashboard-token"
				bind:value={vm.tokenInput}
				type="password"
				autocomplete="off"
				spellcheck={false}
				disabled={vm.saving}
				placeholder={vm.hasSavedCredentials ? 'Enter a new token to replace the stored one' : ''}
			/>
			<p class="text-muted-foreground text-xs">
				Stored sealed on the LuminaVault server and never sent back to this page — no screen can
				show it again, so keep your own copy.
			</p>
		</div>

		{#if vm.hasSavedCredentials && vm.linkedUrl}
			<p class="text-muted-foreground text-xs" data-testid="dashboard-link-saved">
				Linked to <span class="font-mono">{vm.linkedUrl}</span> with a stored token.
			</p>
		{/if}

		<div class="flex flex-wrap gap-2">
			<Button type="submit" disabled={!vm.canSubmit}>
				{#if vm.saving}
					Linking…
				{:else if vm.hasSavedCredentials}
					Save new token
				{:else}
					Link dashboard
				{/if}
			</Button>
		</div>

		<!-- Always mounted so assistive tech hears the probe result. -->
		<div aria-live="polite" data-testid="dashboard-link-outcome">
			{#if vm.outcome}
				{@const outcome = vm.outcome}
				<div
					class="flex flex-col gap-1 rounded-lg border p-4 {outcome.tone === 'error'
						? 'border-destructive/40 bg-destructive/10'
						: 'border-border bg-muted/40'}"
					role={outcome.tone === 'error' ? 'alert' : 'status'}
					data-mode={outcome.mode}
				>
					<p class="text-sm font-medium {outcome.tone === 'error' ? 'text-destructive' : ''}">
						{outcome.title}
					</p>
					<p class="text-muted-foreground text-sm">{outcome.hint}</p>
					{#if outcome.code}
						<p class="text-muted-foreground font-mono text-xs">{outcome.code}</p>
					{/if}
				</div>
			{/if}
		</div>
	</form>
</SettingsSection>
