<script lang="ts">
	import { resolve } from '$app/paths';
	import { redirectAfterAuth } from '#lib/auth/session-init.js';
	import PairingPanel from '#lib/components/auth/PairingPanel.svelte';
</script>

<div class="flex flex-col gap-6">
	<div>
		<h2 class="text-lg font-semibold">Sign in with the app</h2>
	</div>

	<PairingPanel onApproved={() => redirectAfterAuth()} />

	<a href={resolve('login')} class="text-muted-foreground text-center text-sm hover:underline"
		>Sign in with email instead</a
	>
</div>
