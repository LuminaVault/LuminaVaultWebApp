<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { redirectQuery } from '#lib/auth/return-to.js';
	import { redirectAfterAuth } from '#lib/auth/session-init.js';
	import PairingPanel from '#lib/components/auth/PairingPanel.svelte';

	const redirectTo = $derived(page.url.searchParams.get('redirect'));
</script>

<div class="flex flex-col gap-6">
	<div>
		<h2 class="text-lg font-semibold">Sign in with the app</h2>
	</div>

	<PairingPanel onApproved={() => redirectAfterAuth(redirectTo)} />

	<a
		href={resolve(`login${redirectQuery(redirectTo)}`)}
		class="text-muted-foreground text-center text-sm hover:underline">Sign in with email instead</a
	>
</div>
