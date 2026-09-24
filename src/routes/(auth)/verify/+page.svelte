<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import {
		confirmEmailErrorMessage,
		sendCodeErrorMessage,
		validateCode,
		validateEmail
	} from '#lib/auth/forms.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { hasCompletedFunnel } from '#lib/onboarding/funnel.js';
	import { postAuthPath } from '#lib/types/auth.js';

	// Reachable signed in (straight after registering) or signed out (from a
	// mailed deep link). The email is prefilled from whichever is known.
	let email = $state(page.url.searchParams.get('email') ?? session.email ?? '');
	let code = $state(page.url.searchParams.get('code') ?? '');
	let fieldErrors = $state<{ email?: string; code?: string }>({});
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let loading = $state(false);
	let resending = $state(false);
	let verified = $state(false);

	const continuePath = $derived(
		session.isAuthenticated
			? postAuthPath(session.vaultInitialized, hasCompletedFunnel())
			: '/login'
	);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		error = null;
		notice = null;
		fieldErrors = {
			email: validateEmail(email) ?? undefined,
			code: validateCode(code) ?? undefined
		};
		if (fieldErrors.email || fieldErrors.code) return;

		loading = true;
		try {
			await session.confirmEmail(email.trim(), code.trim());
			verified = true;
		} catch (e) {
			error = confirmEmailErrorMessage(e);
		} finally {
			loading = false;
		}
	}

	async function resend() {
		error = null;
		notice = null;
		const emailError = validateEmail(email);
		if (emailError) {
			fieldErrors = { ...fieldErrors, email: emailError };
			return;
		}
		resending = true;
		try {
			await session.sendEmailVerification(email.trim());
			notice = 'A new code is on its way if that email has an unverified account.';
		} catch (e) {
			error = sendCodeErrorMessage(e);
		} finally {
			resending = false;
		}
	}
</script>

<div class="flex flex-col gap-6">
	{#if verified}
		<div class="text-center">
			<h2 class="text-lg font-semibold lv-display">Email verified</h2>
			<p class="text-muted-foreground mt-1 text-sm" role="status">
				{email.trim()} is confirmed. Password resets and security notices go there.
			</p>
		</div>
		<Button class="w-full" onclick={() => goto(resolve(continuePath))}>
			{session.isAuthenticated ? 'Continue' : 'Sign in'}
		</Button>
	{:else}
		<div>
			<h2 class="text-lg font-semibold lv-display">Verify your email</h2>
			<p class="text-muted-foreground mt-1 text-sm">
				Enter the code from your email. Codes expire after 15 minutes.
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
				/>
				{#if fieldErrors.email}
					<p id="email-error" class="text-destructive text-xs">{fieldErrors.email}</p>
				{/if}
			</div>

			<div class="flex flex-col gap-2">
				<label class="text-sm font-medium" for="code">Verification code</label>
				<Input
					id="code"
					inputmode="numeric"
					autocomplete="one-time-code"
					bind:value={code}
					required
					aria-invalid={fieldErrors.code ? true : undefined}
					aria-describedby={fieldErrors.code ? 'code-error' : undefined}
				/>
				{#if fieldErrors.code}
					<p id="code-error" class="text-destructive text-xs">{fieldErrors.code}</p>
				{/if}
			</div>

			{#if error}
				<p class="text-destructive text-sm" role="alert">{error}</p>
			{/if}
			{#if notice}
				<p class="text-sm text-primary" role="status">{notice}</p>
			{/if}

			<Button type="submit" class="w-full" disabled={loading || resending}>
				{loading ? 'Verifying…' : 'Verify email'}
			</Button>
			<Button
				type="button"
				variant="ghost"
				class="w-full"
				disabled={loading || resending}
				onclick={resend}
			>
				{resending ? 'Sending…' : 'Send a new code'}
			</Button>
		</form>

		<a
			href={resolve(continuePath)}
			class="text-muted-foreground text-center text-sm hover:underline"
		>
			{session.isAuthenticated ? 'Skip for now' : 'Back to sign in'}
		</a>
	{/if}
</div>
