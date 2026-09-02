<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Button } from '$lib/components/ui/button';
	import { session } from '$lib/stores/session.svelte';
	import { telemetry } from '$lib/telemetry/posthog';

	let error = $state<string | null>(null);
	let loading = $state(false);

	async function createVault() {
		loading = true;
		error = null;
		try {
			await session.createVault();
			telemetry.capture('web_vault_created');
			await goto(resolve('/home'));
		} catch (e) {
			error = session.formatError(e);
		} finally {
			loading = false;
		}
	}
</script>

<div class="flex flex-col gap-6 text-center">
	<img
		src="/brand/hermie-hero.webp"
		alt=""
		class="mx-auto size-24 object-contain"
		width="687"
		height="1024"
		loading="lazy"
		decoding="async"
	/>

	<div>
		<h2 class="text-lg font-semibold">Create your vault</h2>
		<p class="text-muted-foreground mt-2 text-sm leading-relaxed">
			One tap sets up your folders, default Spaces, and SOUL.md — the same bootstrap the iOS app
			runs on first launch.
		</p>
	</div>

	{#if error}
		<p class="text-destructive text-sm" role="alert">{error}</p>
	{/if}

	<Button class="w-full" disabled={loading} onclick={createVault}>
		{loading ? 'Creating…' : 'Create My Vault'}
	</Button>
</div>
