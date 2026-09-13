<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import QRCode from 'qrcode';
	import { APP_LINKS } from '$lib/brand/copy';
	import { Button } from '$lib/components/ui/button';
	import { session } from '$lib/stores/session.svelte';
	import { pairingQrPayload } from '$lib/types/pairing';

	type Props = {
		onApproved?: () => void | Promise<void>;
	};

	let { onApproved }: Props = $props();

	const POLL_MS = 2000;
	/**
	 * This whole tab assumes the app is already on your phone. Without a way to
	 * get it, someone who has not installed it yet reads an instruction they
	 * cannot follow. Same source as the landing page's app links, so the beta
	 * URL lives in exactly one place.
	 */
	const iosApp = APP_LINKS.find((link) => link.platform === 'ios' && link.href);
	/** Rendered and intrinsic size of the QR image — one number so the box never reflows. */
	const QR_SIZE = 240;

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
				await onApproved?.();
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
				width: QR_SIZE,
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

<div class="flex flex-col items-center gap-4">
	<p class="text-muted-foreground text-center text-sm">
		Open LuminaVault on your iPhone → Settings → Approve Web Sign-In, then scan this code.
	</p>

	{#if qrDataUrl && status === 'waiting'}
		<img
			src={qrDataUrl}
			alt="QR code for web sign-in"
			class="rounded-lg border border-primary/30"
			width={QR_SIZE}
			height={QR_SIZE}
			loading="lazy"
			decoding="async"
		/>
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

	{#if iosApp?.href}
		<p class="text-muted-foreground text-center text-xs">
			Don't have the app yet?
			<!-- Absolute URL on another origin, so no resolve(); see eslint.config.js. -->
			<a
				href={iosApp.href}
				target="_blank"
				rel="noopener noreferrer"
				class="text-foreground hover:underline">Join the iOS beta</a
			>
		</p>
	{/if}
</div>
