<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import {
		MIN_PASSWORD_LENGTH,
		resetPasswordErrorMessage,
		sendCodeErrorMessage,
		validateCode,
		validateEmail,
		validatePassword,
		validatePasswordConfirmation
	} from '#lib/auth/forms.js';
	import { redirectQuery } from '#lib/auth/return-to.js';
	import { redirectAfterAuth } from '#lib/auth/session-init.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { telemetry } from '#lib/telemetry/posthog.js';

	const redirectTo = $derived(page.url.searchParams.get('redirect'));

	// The reset email carries a code, not a link, so the page accepts the
	// email (and, for a mailed deep link, the code) from the query string.
	let email = $state(page.url.searchParams.get('email') ?? '');
	let code = $state(page.url.searchParams.get('code') ?? '');
	let password = $state('');
	let confirmation = $state('');
	let fieldErrors = $state<{
		email?: string;
		code?: string;
		password?: string;
		confirmation?: string;
	}>({});
	let error = $state<string | null>(null);
	let notice = $state<string | null>(null);
	let loading = $state(false);
	let resending = $state(false);

	function validate(): boolean {
		const next = {
			email: validateEmail(email) ?? undefined,
			code: validateCode(code) ?? undefined,
			password: validatePassword(password) ?? undefined,
			confirmation: validatePasswordConfirmation(password, confirmation) ?? undefined
		};
		fieldErrors = next;
		return !next.email && !next.code && !next.password && !next.confirmation;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		error = null;
		notice = null;
		if (!validate()) return;

		loading = true;
		try {
			await session.resetPassword(email.trim(), code.trim(), password);
			if (session.isAuthenticated) {
				telemetry.capture('web_login_completed', { method: 'password_reset' });
				await redirectAfterAuth(redirectTo);
			} else {
				notice = 'Password changed. Sign in with your new password.';
			}
		} catch (e) {
			error = resetPasswordErrorMessage(e);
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
			await session.resendReset(email.trim());
			notice = 'A new code is on its way if that email has an account.';
		} catch (e) {
			error = sendCodeErrorMessage(e);
		} finally {
			resending = false;
		}
	}
</script>

<div class="flex flex-col gap-6">
	<div>
		<h2 class="text-lg font-semibold lv-display">Choose a new password</h2>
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
			<label class="text-sm font-medium" for="code">Reset code</label>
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

		<div class="flex flex-col gap-2">
			<label class="text-sm font-medium" for="password">New password</label>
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
					At least {MIN_PASSWORD_LENGTH} characters. Every other device is signed out.
				</p>
			{/if}
		</div>

		<div class="flex flex-col gap-2">
			<label class="text-sm font-medium" for="confirmation">Repeat new password</label>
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
		{#if notice}
			<p class="text-sm text-primary" role="status">{notice}</p>
		{/if}

		<Button type="submit" class="w-full" disabled={loading || resending}
			>{loading ? 'Changing password…' : 'Change password'}</Button
		>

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
		href={resolve(`login${redirectQuery(redirectTo)}`)}
		class="text-muted-foreground text-center text-sm hover:underline">Back to sign in</a
	>
</div>
