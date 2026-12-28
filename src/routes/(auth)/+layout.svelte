<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import AuthShell from '#lib/components/auth/AuthShell.svelte';
	import { redirectQuery } from '#lib/auth/return-to.js';
	import { ensureSessionBootstrapped, redirectAfterAuth } from '#lib/auth/session-init.js';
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

	/** Sends whoever cannot use this page to the one they need. */
	async function guard(): Promise<void> {
		const path = page.url.pathname;

		if (!session.isAuthenticated) {
			if (path === '/vault/create') {
				await goto(resolve('login'));
			} else if (path === '/oauth/consent') {
				await goto(resolve(`login${redirectQuery(path + page.url.search)}`));
			}
		} else if (path === '/vault/create') {
			if (session.vaultInitialized) await goto(resolve('home'));
		} else if (publicPaths.has(path)) {
			await redirectAfterAuth(page.url.searchParams.get('redirect'));
		} else if (path === '/oauth/consent') {
			if (!session.vaultInitialized) await redirectAfterAuth(path + page.url.search);
		} else if (!session.vaultInitialized && path !== '/verify') {
			await goto(resolve(postAuthPath(false, hasCompletedFunnel())));
		}
	}

	onMount(() => {
		void (async () => {
			try {
				await ensureSessionBootstrapped();
				await guard();
			} finally {
				// Also after a redirect: to another page of this group, this layout
				// stays mounted and nothing would run it again.
				ready = true;
			}
		})();
	});
</script>

{#if ready}
	<AuthShell>
		{@render children()}
	</AuthShell>
{:else}
	<div class="lv-aurora-bg flex min-h-dvh items-center justify-center" data-app-loading>
		<p class="text-muted-foreground text-sm">Loading…</p>
	</div>
{/if}
