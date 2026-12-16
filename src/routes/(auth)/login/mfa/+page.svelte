<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { redirectQuery } from '#lib/auth/return-to.js';
	import { redirectAfterAuth } from '#lib/auth/session-init.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { telemetry } from '#lib/telemetry/posthog.js';

	const redirectTo = $derived(page.url.searchParams.get('redirect'));

	let code = $state('');
	let error = $state<string | null>(null);
	let loading = $state(false);

	onMount(() => {
		if (!session.mfaChallengeId) {
			void goto(resolve(`login${redirectQuery(redirectTo)}`));
		}
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		loading = true;
		error = null;
		try {
			await session.verifyMfa(code.trim());
			telemetry.capture('web_login_completed', { method: 'password_mfa' });
			await redirectAfterAuth(redirectTo);
		} catch (e) {
			error = session.formatError(e);
		} finally {
			loading = false;
		}
	}
</script>

<div class="flex flex-col gap-6">
	<div>
		<h2 class="text-lg font-semibold">Two-factor authentication</h2>
		<p class="text-muted-foreground mt-1 text-sm">Enter the code from your authenticator app.</p>
	</div>

	<form class="flex flex-col gap-4" onsubmit={submit}>
		<div class="flex flex-col gap-2">
			<label class="text-sm font-medium" for="mfa-code">Authentication code</label>
			<Input
				id="mfa-code"
				inputmode="numeric"
				autocomplete="one-time-code"
				bind:value={code}
				required
			/>
		</div>

		{#if error}
			<p class="text-destructive text-sm" role="alert">{error}</p>
		{/if}

		<Button type="submit" class="w-full" disabled={loading}>
			{loading ? 'Verifying…' : 'Verify'}
		</Button>
	</form>

	<a
		href={resolve(`login${redirectQuery(redirectTo)}`)}
		class="text-muted-foreground text-center text-sm hover:underline">Back to sign in</a
	>
</div>
