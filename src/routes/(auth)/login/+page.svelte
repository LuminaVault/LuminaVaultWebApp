<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Tabs from '#lib/components/ui/tabs/index.js';
	import OAuthButtons from '#lib/components/auth/OAuthButtons.svelte';
	import PairingPanel from '#lib/components/auth/PairingPanel.svelte';
	import { redirectQuery } from '#lib/auth/return-to.js';
	import { redirectAfterAuth } from '#lib/auth/session-init.js';
	import { LEGAL } from '#lib/brand/legal.js';
	import { SHIPPED } from '#lib/shipped-features.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { telemetry } from '#lib/telemetry/posthog.js';

	const redirectTo = $derived(page.url.searchParams.get('redirect'));

	let email = $state('');
	let password = $state('');
	let error = $state<string | null>(null);
	let loading = $state(false);
	let activeTab = $state('email');

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		loading = true;
		error = null;
		try {
			const result = await session.signIn(email.trim(), password);
			if (result.kind === 'mfaRequired') {
				await goto(resolve(`login/mfa${redirectQuery(redirectTo)}`));
				return;
			}
			telemetry.capture('web_login_completed', { method: 'password' });
			await redirectAfterAuth(redirectTo);
		} catch (e) {
			error = session.formatError(e);
		} finally {
			loading = false;
		}
	}

	async function onOAuthSignedIn(provider: 'google' | 'apple') {
		telemetry.capture('web_login_completed', { method: provider });
		await redirectAfterAuth(redirectTo);
	}

	async function onPairingApproved() {
		telemetry.capture('web_login_completed', { method: 'app_pairing' });
		await redirectAfterAuth(redirectTo);
	}
</script>

<div class="flex flex-col gap-6">
	<div>
		<h2 class="text-lg font-semibold lv-display">Sign in</h2>
		<p class="text-muted-foreground mt-1 text-sm">Access your LuminaVault brain from the web.</p>
	</div>

	<Tabs.Root bind:value={activeTab}>
		<Tabs.List class="grid w-full grid-cols-2">
			<Tabs.Trigger value="email">Email</Tabs.Trigger>
			<Tabs.Trigger value="app">LuminaVault app</Tabs.Trigger>
		</Tabs.List>

		<Tabs.Content value="email" class="mt-4 flex flex-col gap-4">
			<form class="flex flex-col gap-4" onsubmit={submit}>
				<div class="flex flex-col gap-2">
					<label class="text-sm font-medium" for="email">Email</label>
					<Input id="email" type="email" autocomplete="email" bind:value={email} required />
				</div>
				<div class="flex flex-col gap-2">
					<label class="text-sm font-medium" for="password">Password</label>
					<Input
						id="password"
						type="password"
						autocomplete="current-password"
						bind:value={password}
						required
					/>
				</div>

				{#if error}
					<p class="text-destructive text-sm" role="alert">{error}</p>
				{/if}

				<Button type="submit" class="w-full" disabled={loading}>
					{loading ? 'Signing in…' : 'Sign in'}
				</Button>

				{#if SHIPPED.outgoingEmail}
					<a
						href={resolve(`forgot-password${redirectQuery(redirectTo)}`)}
						class="text-muted-foreground text-center text-sm hover:underline"
					>
						Forgot password?
					</a>
				{:else}
					<a
						href={`mailto:${LEGAL.supportEmail}?subject=Reset%20my%20LuminaVault%20password`}
						class="text-muted-foreground text-center text-sm hover:underline"
					>
						Forgot password? Email us
					</a>
				{/if}
			</form>

			<OAuthButtons onSignedIn={onOAuthSignedIn} />
		</Tabs.Content>

		<Tabs.Content value="app" class="mt-4">
			<PairingPanel onApproved={onPairingApproved} />
		</Tabs.Content>
	</Tabs.Root>

	<p class="text-muted-foreground text-center text-sm">
		New here?

		<a
			href={resolve(`register${redirectQuery(redirectTo)}`)}
			class="text-foreground hover:underline">Create account</a
		>
	</p>
</div>
