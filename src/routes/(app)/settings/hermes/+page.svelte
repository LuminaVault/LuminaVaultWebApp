<script lang="ts">
	import { onMount } from 'svelte';
	import DashboardLinkCard from '#lib/components/hermes/DashboardLinkCard.svelte';
	import MirrorStatusCard from '#lib/components/hermes/MirrorStatusCard.svelte';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { formatRelativeTime } from '#lib/dashboard/format.js';
	import { createHermesConfigViewModel } from '#lib/settings/hermes-config.svelte.js';
	import { createHermesMirrorViewModel } from '#lib/settings/hermes-mirror.svelte.js';
	import { toast } from 'svelte-sonner';

	const vm = createHermesConfigViewModel();
	// Owned here rather than inside the card so linking a dashboard can refresh
	// the mirror beneath it — the two are one flow on this page.
	const mirror = createHermesMirrorViewModel();

	onMount(() => {
		void vm.load();
	});

	async function test() {
		await vm.test();
		if (vm.testMessage) toast.success(vm.testMessage);
		if (vm.error) toast.error(vm.error);
	}
</script>

<div class="flex flex-col gap-6 pb-8">
	<header class="flex flex-col gap-3">
		<div>
			<p class="text-muted-foreground mt-1 text-sm">
				Point LuminaVault at your self-hosted Hermes or use the managed default.
			</p>
		</div>
	</header>

	{#if vm.viewState.kind === 'loading'}
		<p class="text-muted-foreground text-sm">Loading…</p>
	{:else if vm.viewState.kind === 'empty'}
		<SettingsSection
			title="Managed Hermes"
			description="You're on LuminaVault managed Hermes — nothing to configure."
		>
			<div class="text-muted-foreground mb-4 text-sm">
				<p class="mb-2">To connect your own instead, you need:</p>
				<ul class="list-disc space-y-1 pl-5">
					<li>
						Hermes running with its API server enabled —
						<span class="font-mono">API_SERVER_ENABLED=true</span> on port
						<span class="font-mono">8642</span>.
					</li>
					<li>
						A reachability path the <em>LuminaVault server</em> can dial. A public HTTPS hostname or
						Cloudflare Tunnel works from the managed cloud API. A tailnet address (<span
							class="font-mono">100.x</span
						>
						or <span class="font-mono">*.ts.net</span>) works only when this web app is signed into
						a self-hosted LuminaVault on the same tailnet — the managed cloud API cannot join your
						tailnet.
					</li>
					<li>
						Its <span class="font-mono">API_SERVER_KEY</span>, which you paste as a bearer token.
					</li>
				</ul>
			</div>
			<Button onclick={() => vm.startEditing(null)}>Connect my own Hermes</Button>
		</SettingsSection>
	{:else if vm.viewState.kind === 'configured'}
		{@const config = vm.viewState.config}
		<SettingsSection title="Connected Hermes">
			<dl class="grid gap-2 text-sm">
				<div class="flex justify-between gap-4">
					<dt class="text-muted-foreground">Base URL</dt>
					<dd class="font-mono text-right">{config.baseUrl}</dd>
				</div>
				<div class="flex justify-between gap-4">
					<dt class="text-muted-foreground">Authentication</dt>
					<dd>{config.hasAuthHeader ? 'Set' : 'None'}</dd>
				</div>
				<div class="flex justify-between gap-4">
					<dt class="text-muted-foreground">Verified</dt>
					<dd>{config.verifiedAt ? formatRelativeTime(config.verifiedAt) : 'Not verified'}</dd>
				</div>
			</dl>
			<div class="mt-4 flex flex-wrap gap-2">
				<Button variant="outline" disabled={vm.isWorking} onclick={() => void test()}
					>Test again</Button
				>
				<Button variant="outline" disabled={vm.isWorking} onclick={() => vm.startEditing(config)}>
					Update credentials
				</Button>
				<Button variant="destructive" disabled={vm.isWorking} onclick={() => void vm.disconnect()}>
					Disconnect
				</Button>
			</div>
		</SettingsSection>

		<DashboardLinkCard onLinked={() => void mirror.load()} />

		<MirrorStatusCard vm={mirror} />
	{:else if vm.viewState.kind === 'editing'}
		<SettingsSection title="Hermes connection">
			<div class="flex flex-col gap-3">
				<label class="text-sm font-medium" for="hermes-url">Base URL</label>
				<Input
					id="hermes-url"
					bind:value={vm.baseUrlInput}
					placeholder="https://hermes.yourdomain.com"
				/>
				<p class="text-muted-foreground -mt-1 text-xs">
					Point this at your Hermes <span class="font-mono">api_server</span> (port
					<span class="font-mono">8642</span>), not the dashboard on
					<span class="font-mono">9119</span> that Hermes Desktop uses. From the managed cloud API use
					public HTTPS (a Cloudflare Tunnel is easiest). A tailnet URL works only if you overrode Settings
					→ Server to a LuminaVault instance on that tailnet.
				</p>

				{#each vm.urlWarnings as warning (warning.kind)}
					<p class="text-warning -mt-1 text-xs" role="status">{warning.message}</p>
				{/each}

				<label class="text-sm font-medium" for="auth-mode">Authentication</label>
				<select
					id="auth-mode"
					class="border-input bg-background rounded-lg border px-3 py-2 text-sm"
					bind:value={vm.authMode}
				>
					<option value="none">None</option>
					<option value="bearer">Bearer token</option>
					<option value="basic">Username & password</option>
				</select>

				{#if vm.authMode === 'bearer'}
					<Input bind:value={vm.bearerToken} placeholder="Bearer token" type="password" />
					<p class="text-muted-foreground -mt-1 text-xs">
						This is your Hermes <span class="font-mono">API_SERVER_KEY</span>.
					</p>
				{:else if vm.authMode === 'basic'}
					<Input bind:value={vm.basicUsername} placeholder="Username" autocomplete="username" />
					<Input
						bind:value={vm.basicPassword}
						placeholder="Password"
						type="password"
						autocomplete="current-password"
					/>
				{/if}
			</div>
			<div class="mt-4 flex flex-wrap gap-2">
				<Button disabled={vm.isWorking} onclick={() => void vm.save()}>Save</Button>
				<Button
					variant="outline"
					disabled={vm.isWorking}
					onclick={() =>
						vm.cancelEditing(vm.viewState.kind === 'editing' ? vm.viewState.config : null)}
				>
					Cancel
				</Button>
			</div>
		</SettingsSection>
	{/if}

	{#if vm.error}
		<p class="text-destructive text-sm" role="alert">{vm.error}</p>
	{/if}
	{#if vm.testMessage && vm.viewState.kind !== 'configured'}
		<p class="text-sm">{vm.testMessage}</p>
	{/if}
</div>
