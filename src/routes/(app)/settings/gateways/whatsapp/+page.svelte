<script lang="ts">
	import { resolve } from '$app/paths';
	import { setPageTitle } from '#lib/navigation/page-chrome.svelte.js';
	import { onMount } from 'svelte';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { parseWhatsAppPairEvent } from '#lib/settings/whatsapp-pair-events.js';
	import { formatSettingsError } from '#lib/settings/errors.js';
	import { isAPIError } from '#lib/api/errors.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { toast } from 'svelte-sonner';
	import { ArrowLeft } from '@lucide/svelte';

	let isRunning = $state(false);
	let error = $state<string | null>(null);
	let unavailable = $state(false);
	let qrArt = $state('');
	let status = $state('');
	let linked = $state(false);
	let abortController: AbortController | null = null;

	onMount(() => {
		return () => abortController?.abort();
	});

	async function startPairing() {
		isRunning = true;
		error = null;
		unavailable = false;
		qrArt = '';
		status = '';
		linked = false;
		abortController?.abort();
		abortController = new AbortController();

		try {
			const started = await session.api.request<{ sessionID: string }>(
				'/v1/me/hermes-gateways/whatsapp/pair',
				{ method: 'POST' }
			);

			await session.api.requestStream(
				`/v1/me/hermes-gateways/whatsapp/pair/${started.sessionID}/stream`,
				{
					method: 'GET',
					signal: abortController.signal,
					onEvent: (data) => {
						const event = parseWhatsAppPairEvent(data);
						switch (event.kind) {
							case 'qr':
								qrArt = event.art;
								break;
							case 'status':
								status = event.status;
								break;
							case 'linked':
								linked = true;
								toast.success('WhatsApp linked.');
								break;
							case 'error':
								error = event.message;
								break;
						}
					}
				}
			);
		} catch (err) {
			if (abortController?.signal.aborted) return;
			if (isAPIError(err) && err.kind === 'httpError' && err.statusCode === 404) {
				unavailable = true;
				error = 'WhatsApp pairing unavailable on this deployment.';
			} else {
				error = formatSettingsError(err, 'Pairing failed.');
			}
		} finally {
			isRunning = false;
		}
	}

	function stop() {
		abortController?.abort();
		isRunning = false;
	}

	setPageTitle(() => 'WhatsApp pairing');
</script>

<div class="flex flex-col gap-6 pb-8">
	<header class="flex flex-col gap-3">
		<Button variant="ghost" size="sm" class="w-fit gap-1 px-0" href={resolve('settings/gateways')}
			><ArrowLeft class="size-4" />Gateways</Button
		>

		<div>
			<p class="text-muted-foreground mt-1 text-sm">
				Scan the QR with WhatsApp → Linked Devices. Pairing runs inside your Hermes container.
			</p>
		</div>
	</header>

	<SettingsSection title="Pair session">
		<div class="flex flex-wrap gap-2">
			<Button disabled={isRunning} onclick={() => void startPairing()}>
				{isRunning ? 'Waiting for scan…' : 'Start pairing'}
			</Button>
			{#if isRunning}
				<Button variant="outline" onclick={stop}>Stop</Button>
			{/if}
		</div>
		{#if status}
			<p class="text-muted-foreground mt-3 text-sm">Status: {status}</p>
		{/if}
		{#if linked}
			<p class="mt-3 text-sm text-green-300">Device linked successfully.</p>
		{/if}
	</SettingsSection>

	{#if qrArt}
		<SettingsSection title="QR code">
			<pre class="overflow-x-auto rounded-lg bg-black/40 p-3 text-[10px] leading-none">{qrArt}</pre>
		</SettingsSection>
	{/if}

	{#if unavailable || error}
		<p class="text-destructive text-sm" role="alert">{error}</p>
	{/if}
</div>
