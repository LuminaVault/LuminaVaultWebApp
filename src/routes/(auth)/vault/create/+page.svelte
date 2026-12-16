<script lang="ts">
	import { onMount } from 'svelte';
	import { takeAfterVault } from '#lib/auth/return-to.js';
	import { redirectAfterAuth } from '#lib/auth/session-init.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import {
		createHermesVault,
		describeHermesMirrorError,
		type HermesVaultCreateResult
	} from '#lib/api/hermes-mirror.js';
	import { isAPIError } from '#lib/api/errors.js';
	import type { HermesConfigGetResponse } from '#lib/settings/types.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { telemetry } from '#lib/telemetry/posthog.js';

	let error = $state<string | null>(null);
	let loading = $state(false);
	let leaving = $state(false);

	// Someone who linked their own Hermes before creating a vault (the iOS
	// onboarding allows it) can have the same vault laid out on Hermes in the
	// same step. `GET /v1/settings/hermes` answers 404 for everyone else.
	let hermesLinked = $state(false);
	let hermesBusy = $state(false);
	let hermesResult = $state<HermesVaultCreateResult | null>(null);
	let hermesError = $state<string | null>(null);

	onMount(() => {
		void (async () => {
			try {
				await session.api.request<HermesConfigGetResponse>('/v1/settings/hermes');
				hermesLinked = true;
			} catch {
				// 404 = managed Hermes; anything else is not this page's problem.
				hermesLinked = false;
			}
		})();
	});

	async function ensureLuminaVault(): Promise<boolean> {
		if (session.vaultInitialized) return true;
		try {
			await session.createVault();
			telemetry.capture('web_vault_created');
			return true;
		} catch (e) {
			error = session.formatError(e);
			return false;
		}
	}

	async function createVault() {
		loading = true;
		error = null;
		try {
			if (await ensureLuminaVault()) await leave();
		} finally {
			loading = false;
		}
	}

	async function createVaultOnHermes() {
		hermesBusy = true;
		error = null;
		hermesError = null;
		try {
			if (!(await ensureLuminaVault())) return;
			try {
				const result = await createHermesVault(session.api);
				hermesResult = result;
				telemetry.capture('web_mirror_vault_create', {
					alreadyExisted: result.alreadyExisted,
					installedSkills: result.installedSkills.length,
					origin: 'vault_create'
				});
			} catch (e) {
				hermesError = isAPIError(e)
					? describeHermesMirrorError(e, 'Could not create the vault on your Hermes.')
					: session.formatError(e);
			}
		} finally {
			hermesBusy = false;
		}
	}

	/** Once: the remembered destination is handed out a single time. */
	async function leave() {
		if (leaving) return;
		leaving = true;
		try {
			await redirectAfterAuth(takeAfterVault());
		} finally {
			leaving = false;
		}
	}

	const busy = $derived(loading || hermesBusy);
	/** The LuminaVault vault exists; the only thing left is to go home. */
	const done = $derived(
		session.vaultInitialized && (hermesResult !== null || hermesError !== null)
	);
</script>

<div class="flex flex-col gap-6 text-center">
	<img
		src="/brand/mascot.webp"
		alt=""
		class="mx-auto size-24 object-contain"
		width="687"
		height="1024"
		loading="lazy"
		decoding="async"
	/>

	<div>
		<h2 class="text-lg font-semibold">Create your vault</h2>
		<p class="text-muted-foreground mt-2 text-sm leading-relaxed">
			One tap sets up your folders, default Spaces, and SOUL.md — the same bootstrap the iOS app
			runs on first launch.
		</p>
	</div>

	{#if error}
		<p class="text-destructive text-sm" role="alert">{error}</p>
	{/if}

	{#if hermesResult}
		<div
			class="border-border/70 bg-card/50 rounded-lg border p-4 text-left text-sm"
			role="status"
			data-testid="hermes-vault-result"
		>
			<p class="font-medium">
				{hermesResult.alreadyExisted
					? 'Your Hermes already had a vault.'
					: 'Created the vault on your Hermes too.'}
			</p>
			<p class="text-muted-foreground mt-1 font-mono text-xs">{hermesResult.vaultPath}</p>
			{#if hermesResult.installedSkills.length > 0}
				<p class="text-muted-foreground mt-2 text-xs">
					Installed {hermesResult.installedSkills.length === 1
						? '1 skill'
						: `${hermesResult.installedSkills.length} skills`}: {hermesResult.installedSkills.join(
						', '
					)}
				</p>
			{/if}
		</div>
	{:else if hermesError}
		<div
			class="border-destructive/40 bg-destructive/10 rounded-lg border p-4 text-left text-sm"
			role="alert"
			data-testid="hermes-vault-result"
		>
			<p class="text-destructive font-medium">
				Your LuminaVault vault is ready, but not on Hermes.
			</p>
			<p class="text-muted-foreground mt-1">{hermesError}</p>
			<p class="text-muted-foreground mt-1 text-xs">
				You can try again later from Settings › Hermes.
			</p>
		</div>
	{/if}

	{#if done}
		<Button class="w-full" disabled={leaving} onclick={() => void leave()}>Continue</Button>
	{:else}
		<Button class="w-full" disabled={busy} onclick={createVault}>
			{loading ? 'Creating…' : 'Create My Vault'}
		</Button>
		{#if hermesLinked}
			<Button class="w-full" variant="outline" disabled={busy} onclick={createVaultOnHermes}>
				{hermesBusy ? 'Creating on Hermes…' : 'Also create it on my Hermes'}
			</Button>
			<p class="text-muted-foreground -mt-3 text-xs">
				Lays out the same folders on your Hermes and installs the knowledge-base skills, so what
				Hermes learns lands here.
			</p>
		{/if}
	{/if}
</div>
