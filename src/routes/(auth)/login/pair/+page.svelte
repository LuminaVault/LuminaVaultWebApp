<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import QRCode from 'qrcode';
	import { goto } from '$app/navigation';
	import { Button } from '$lib/components/ui/button';
	import { redirectAfterAuth } from '$lib/auth/session-init';
	import { session } from '$lib/stores/session.svelte';
	import { pairingQrPayload } from '$lib/types/pairing';

	const POLL_MS = 2000;

	let qrDataUrl = $state<string | null>(null);
	let pairingId = $state<string | null>(null);
	let expiresAt = $state<number | null>(null);
	let status = $state<'starting' | 'waiting' | 'approved' | 'expired' | 'error'>('starting');
	let error = $state<string | null>(null);
	let pollTimer: ReturnType<typeof setInterval> | null = null;
	let expiryTimer: ReturnType<typeof setTimeout> | null = null;

	function stopPolling(): void {
		if (pollTimer) clearInterval(pollTimer);
		pollTimer = null;
		if (expiryTimer) clearTimeout(expiryTimer);
		expiryTimer = null;
	}

	async function pollOnce(): Promise<void> {
		if (!pairingId) return;
		try {
			const result = await session.pollPairing(pairingId);
			if (result.approved) {
				stopPolling();
				status = 'approved';
				session.handlePairingSuccess(result);
				await redirectAfterAuth();
			}
		} catch (e) {
			stopPolling();
			status = 'error';
			error = session.formatError(e);
		}
	}

	async function startPairing(): Promise<void> {
		stopPolling();
		status = 'starting';
		error = null;
		qrDataUrl = null;

		try {
			const start = await session.startPairing();
			pairingId = start.pairingId;
			expiresAt = start.expiresAt;
			const payload = pairingQrPayload(start.pairingId, start.code);
			qrDataUrl = await QRCode.toDataURL(payload, {
				margin: 2,
				width: 240,
				color: { dark: '#00D4FF', light: '#070D1E' }
			});
			status = 'waiting';

			pollTimer = setInterval(() => {
				void pollOnce();
			}, POLL_MS);

			const ttl = Math.max(0, start.expiresAt - Date.now());
			expiryTimer = setTimeout(() => {
				stopPolling();
				if (status === 'waiting') {
					status = 'expired';
				}
			}, ttl);
		} catch (e) {
			status = 'error';
			error = session.formatError(e);
		}
	}

	onMount(() => {
		void startPairing();
	});

	onDestroy(stopPolling);
</script>

<div class="flex flex-col gap-6">
	<div>
		<h2 class="text-lg font-semibold">Sign in with the app</h2>
		<p class="text-muted-foreground mt-1 text-sm">
			Open LuminaVault on your iPhone → Settings → Approve Web Sign-In, then scan this code.
		</p>
	</div>

	<div class="flex flex-col items-center gap-4">
		{#if qrDataUrl && status === 'waiting'}
			<img src={qrDataUrl} alt="QR code for web sign-in" class="rounded-lg border border-primary/30" />
			<p class="text-muted-foreground text-center text-xs">Waiting for approval…</p>
			{#if expiresAt}
				<p class="text-muted-foreground text-xs">
					Expires {new Date(expiresAt).toLocaleTimeString()}
				</p>
			{/if}
		{:else if status === 'starting'}
			<p class="text-muted-foreground text-sm">Generating QR code…</p>
		{:else if status === 'expired'}
			<p class="text-muted-foreground text-sm">This code expired.</p>
			<Button onclick={() => startPairing()}>Get a new code</Button>
		{:else if status === 'error' && error}
			<p class="text-destructive text-sm" role="alert">{error}</p>
			<Button variant="outline" onclick={() => startPairing()}>Try again</Button>
		{/if}
	</div>

	<a href="/login" class="text-muted-foreground text-center text-sm hover:underline">
		Sign in with email instead
	</a>
</div>
