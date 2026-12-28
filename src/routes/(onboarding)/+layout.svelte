<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { ensureSessionBootstrapped } from '#lib/auth/session-init.js';
	import { session } from '#lib/stores/session.svelte.js';

	let { children } = $props();
	let ready = $state(false);

	/**
	 * The funnel sits between "has an account" and "has a vault".
	 *
	 * Signed out, there is nothing to personalise, so sign in first. With a
	 * vault already, the user is returning and the funnel is just twelve screens
	 * between them and their notes.
	 */
	onMount(() => {
		void (async () => {
			await ensureSessionBootstrapped();

			if (!session.isAuthenticated) {
				await goto(resolve('login'));
				return;
			}
			if (session.vaultInitialized) {
				await goto(resolve('home'));
				return;
			}

			ready = true;
		})();
	});
</script>

{#if ready}
	<div class="lv-aurora-bg lv-aurora-animated text-foreground min-h-dvh">
		{@render children()}
	</div>
{:else}
	<div class="lv-aurora-bg flex min-h-dvh items-center justify-center" data-app-loading>
		<p class="text-muted-foreground text-sm">Loading…</p>
	</div>
{/if}
