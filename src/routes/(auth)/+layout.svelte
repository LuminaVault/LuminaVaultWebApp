<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import AuthShell from '$lib/components/auth/AuthShell.svelte';
	import { ensureSessionBootstrapped } from '$lib/auth/session-init';
	import { session } from '$lib/stores/session.svelte';
	import { postAuthPath } from '$lib/types/auth';

	let { children } = $props();
	let ready = $state(false);

	const publicPaths = ['/login', '/login/mfa', '/login/pair'];

	onMount(() => {
		void (async () => {
			await ensureSessionBootstrapped();

			const path = page.url.pathname;

			if (session.isAuthenticated) {
				if (path === '/vault/create') {
					if (session.vaultInitialized) {
						await goto(resolve('/home'));
						return;
					}
				} else if (publicPaths.includes(path)) {
					await goto(resolve(postAuthPath(session.vaultInitialized)));
					return;
				} else if (!session.vaultInitialized) {
					await goto(resolve('/vault/create'));
					return;
				}
			} else if (path === '/vault/create') {
				await goto(resolve('/login'));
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
