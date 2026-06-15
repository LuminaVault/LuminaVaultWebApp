<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { redirectAfterAuth } from '$lib/auth/session-init';
	import { session } from '$lib/stores/session.svelte';

	let email = $state('');
	let password = $state('');
	let error = $state<string | null>(null);
	let loading = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		loading = true;
		error = null;
		try {
			const result = await session.signIn(email.trim(), password);
			if (result.kind === 'mfaRequired') {
				await goto('/login/mfa');
				return;
			}
			await redirectAfterAuth(page.url.searchParams.get('redirect'));
		} catch (e) {
			error = session.formatError(e);
		} finally {
			loading = false;
		}
	}
</script>

<div class="flex flex-col gap-6">
	<div>
		<h2 class="text-lg font-semibold">Sign in</h2>
		<p class="text-muted-foreground mt-1 text-sm">Use your LuminaVault email and password.</p>
	</div>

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
	</form>

	<div class="border-border flex flex-col gap-2 border-t pt-4 text-center text-sm">
		<p class="text-muted-foreground">Prefer your phone?</p>
		<a href="/login/pair" class="text-primary hover:underline">Sign in with the LuminaVault app</a>
	</div>
</div>
