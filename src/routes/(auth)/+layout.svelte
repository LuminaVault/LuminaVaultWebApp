<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import AuthShell from '#lib/components/auth/AuthShell.svelte';
	import { ensureSessionBootstrapped } from '#lib/auth/session-init.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { hasCompletedFunnel } from '#lib/onboarding/funnel.js';
	import { postAuthPath } from '#lib/types/auth.js';

	let { children } = $props();
	let ready = $state(false);

	// Signed-in users are bounced off these to the app. `/verify` is absent on
	// purpose: it is reachable both straight after registering (signed in) and
	// from a mailed link (signed out).
	const publicPaths = new Set([
		'/login',
		'/login/mfa',
		'/login/pair',
		'/register',
		'/forgot-password',
		'/reset-password'
	]);

	onMount(() => {
		void (async () => {
			await ensureSessionBootstrapped();

			const path = page.url.pathname;

			if (session.isAuthenticated) {
				if (path === '/vault/create') {
					if (session.vaultInitialized) {
						await goto(resolve('home'));
						return;
					}
				} else if (publicPaths.has(path)) {
					await goto(resolve(postAuthPath(session.vaultInitialized, hasCompletedFunnel())));
					return;
				} else if (!session.vaultInitialized && path !== '/verify') {
					await goto(resolve(postAuthPath(false, hasCompletedFunnel())));
					return;
				}
			} else if (path === '/vault/create') {
				await goto(resolve('login'));
				return;
			}

			ready = true;
		})();
	});
</script>

{#if ready}
	<AuthShell>
		{@render children()}
	</AuthShell>
{:else}
	<div class="lv-aurora-bg flex min-h-dvh items-center justify-center">
		<p class="text-muted-foreground text-sm">Loading…</p>
	</div>
{/if}
