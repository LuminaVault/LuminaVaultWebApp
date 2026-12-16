<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import {
		MIN_PASSWORD_LENGTH,
		normalizeUsername,
		registerErrorMessage,
		validateEmail,
		validatePassword,
		validatePasswordConfirmation,
		validateUsername
	} from '#lib/auth/forms.js';
	import OAuthButtons from '#lib/components/auth/OAuthButtons.svelte';
	import { redirectQuery } from '#lib/auth/return-to.js';
	import { redirectAfterAuth } from '#lib/auth/session-init.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { telemetry } from '#lib/telemetry/posthog.js';

	const redirectTo = $derived(page.url.searchParams.get('redirect'));

	let email = $state('');
	let username = $state('');
	let password = $state('');
	let confirmation = $state('');
	let fieldErrors = $state<{
		email?: string;
		username?: string;
		password?: string;
		confirmation?: string;
	}>({});
	let error = $state<string | null>(null);
	let loading = $state(false);
	let started = false;

	// Fires once per visit, on the first attempt — not on page load, which the
	// pageview already covers. `started` vs `completed` is the funnel's drop-off.
	function markStarted() {
		if (started) return;
		started = true;
		telemetry.capture('web_register_started');
	}

	function validate(): boolean {
		const next = {
			email: validateEmail(email) ?? undefined,
			username: validateUsername(username) ?? undefined,
			password: validatePassword(password) ?? undefined,
			confirmation: validatePasswordConfirmation(password, confirmation) ?? undefined
		};
		fieldErrors = next;
		return !next.email && !next.username && !next.password && !next.confirmation;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		markStarted();
		error = null;
		if (!validate()) return;

		loading = true;
		try {
			const address = email.trim();
			await session.register(address, normalizeUsername(username), password);
			telemetry.capture('web_register_completed', { method: 'password' });
			// The verification code is a courtesy, not a gate: a failure here must
			// not stop a brand-new user from reaching their vault.
			void session.sendEmailVerification(address).catch(() => {});
			await redirectAfterAuth(redirectTo);
		} catch (e) {
			error = registerErrorMessage(e);
		} finally {
			loading = false;
		}
	}

	/**
	 * Apple and Google accounts are created by the exchange itself — there is no
	 * separate registration step, so this lands in the same place a password
	 * sign-up does.
	 */
	async function onOAuthSignedIn(provider: 'google' | 'apple') {
		telemetry.capture('web_register_completed', { method: provider });
		await redirectAfterAuth(redirectTo);
	}
</script>

<div class="flex flex-col gap-6">
	<div>
		<h2 class="text-lg font-semibold lv-display">Create your account</h2>
		<p class="text-muted-foreground mt-1 text-sm">
			Your vault is yours from the first capture. Free to start.
		</p>
	</div>

	<form class="flex flex-col gap-4" onsubmit={submit} novalidate>
		<div class="flex flex-col gap-2">
			<label class="text-sm font-medium" for="email">Email</label>
			<Input
				id="email"
				type="email"
				autocomplete="email"
				bind:value={email}
				required
				aria-invalid={fieldErrors.email ? true : undefined}
				aria-describedby={fieldErrors.email ? 'email-error' : undefined}
				oninput={markStarted}
			/>
			{#if fieldErrors.email}
				<p id="email-error" class="text-destructive text-xs">{fieldErrors.email}</p>
			{/if}
		</div>

		<div class="flex flex-col gap-2">
			<label class="text-sm font-medium" for="username">Username</label>
			<Input
				id="username"
				type="text"
				autocomplete="username"
				autocapitalize="off"
				spellcheck={false}
				bind:value={username}
				required
				aria-invalid={fieldErrors.username ? true : undefined}
				aria-describedby={fieldErrors.username ? 'username-error' : 'username-hint'}
			/>
			{#if fieldErrors.username}
				<p id="username-error" class="text-destructive text-xs">{fieldErrors.username}</p>
			{:else}
				<p id="username-hint" class="text-muted-foreground text-xs">
					Lowercase letters, numbers and hyphens. This names your vault.
				</p>
			{/if}
		</div>

		<div class="flex flex-col gap-2">
			<label class="text-sm font-medium" for="password">Password</label>
			<Input
				id="password"
				type="password"
				autocomplete="new-password"
				bind:value={password}
				required
				minlength={MIN_PASSWORD_LENGTH}
				aria-invalid={fieldErrors.password ? true : undefined}
				aria-describedby={fieldErrors.password ? 'password-error' : 'password-hint'}
			/>
			{#if fieldErrors.password}
				<p id="password-error" class="text-destructive text-xs">{fieldErrors.password}</p>
			{:else}
				<p id="password-hint" class="text-muted-foreground text-xs">
					At least {MIN_PASSWORD_LENGTH} characters.
				</p>
			{/if}
		</div>

		<div class="flex flex-col gap-2">
			<label class="text-sm font-medium" for="confirmation">Repeat password</label>
			<Input
				id="confirmation"
				type="password"
				autocomplete="new-password"
				bind:value={confirmation}
				required
				aria-invalid={fieldErrors.confirmation ? true : undefined}
				aria-describedby={fieldErrors.confirmation ? 'confirmation-error' : undefined}
			/>
			{#if fieldErrors.confirmation}
				<p id="confirmation-error" class="text-destructive text-xs">{fieldErrors.confirmation}</p>
			{/if}
		</div>

		{#if error}
			<p class="text-destructive text-sm" role="alert">{error}</p>
		{/if}

		<Button type="submit" class="w-full" disabled={loading}>
			{loading ? 'Creating your account…' : 'Create account'}
		</Button>

		<p class="text-muted-foreground text-center text-xs">
			By creating an account you agree to the

			<a href={resolve('terms')} class="underline hover:text-foreground">Terms</a>

			and the

			<a href={resolve('privacy')} class="underline hover:text-foreground">Privacy Policy</a>

			.
		</p>
	</form>

	<OAuthButtons onSignedIn={onOAuthSignedIn} />

	<p class="text-muted-foreground text-center text-sm">
		Already have an account?

		<a href={resolve(`login${redirectQuery(redirectTo)}`)} class="text-foreground hover:underline"
			>Sign in</a
		>
	</p>
</div>
