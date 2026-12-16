<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { redirectQuery } from '#lib/auth/return-to.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { sendCodeErrorMessage, validateEmail } from '#lib/auth/forms.js';
	import { session } from '#lib/stores/session.svelte.js';

	const onward = $derived(redirectQuery(page.url.searchParams.get('redirect')));

	let email = $state('');
	let fieldError = $state<string | null>(null);
	let error = $state<string | null>(null);
	let loading = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		error = null;
		fieldError = validateEmail(email);
		if (fieldError) return;

		loading = true;
		const address = email.trim();
		try {
			await session.forgotPassword(address);
			// The server answers 204 whether or not the address exists; the reset
			// page says so, and takes the email along so it is not typed twice.
			await goto(
				resolve(`reset-password?email=${encodeURIComponent(address)}${onward.replace('?', '&')}`)
			);
		} catch (e) {
			error = sendCodeErrorMessage(e);
		} finally {
			loading = false;
		}
	}
</script>

<div class="flex flex-col gap-6">
	<div>
		<h2 class="text-lg font-semibold lv-display">Reset your password</h2>
		<p class="text-muted-foreground mt-1 text-sm">
			Enter the email you signed up with. If it has an account, a code is on its way.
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
				aria-invalid={fieldError ? true : undefined}
				aria-describedby={fieldError ? 'email-error' : undefined}
			/>
			{#if fieldError}
				<p id="email-error" class="text-destructive text-xs">{fieldError}</p>
			{/if}
		</div>

		{#if error}
			<p class="text-destructive text-sm" role="alert">{error}</p>
		{/if}

		<Button type="submit" class="w-full" disabled={loading}>
			{loading ? 'Sending code…' : 'Send reset code'}
		</Button>
	</form>

	<div class="flex flex-col items-center gap-2 text-sm">
		<a href={resolve(`reset-password${onward}`)} class="text-muted-foreground hover:underline"
			>Already have a code?</a
		>

		<a href={resolve(`login${onward}`)} class="text-muted-foreground hover:underline"
			>Back to sign in</a
		>
	</div>
</div>
