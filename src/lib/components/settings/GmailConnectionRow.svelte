<script lang="ts">
	/*
	 * "Connect Gmail" — the Calendar row's twin. Same Google grant, one more
	 * read-only scope. The page owns the return from Google (reading the
	 * address and toasting); this row owns status, connect and disconnect.
	 */
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { Button } from '#lib/components/ui/button/index.js';
	import { friendlyLoadError } from '#lib/dashboard/format.js';
	import {
		GMAIL_PRIVACY_LINE,
		disconnectGmail,
		getGmailStatus,
		gmailConnectErrorMessage,
		gmailDisconnectNote,
		gmailStatusLine,
		startGmailConnect,
		type GmailApi,
		type GmailStatus
	} from '#lib/settings/gmail.js';

	let {
		api,
		returnTo,
		justConnected = false,
		navigate = (url: string) => window.location.assign(url),
		onChange
	}: {
		api: GmailApi;
		/** Where Google should send the browser back to. */
		returnTo: () => string;
		/** This load is a `status=ok` return from a Gmail connect. */
		justConnected?: boolean;
		navigate?: (url: string) => void;
		/** Called after a disconnect, which can change the Calendar row too. */
		onChange?: () => void;
	} = $props();

	let status = $state<GmailStatus | null>(null);
	let loadError = $state<string | null>(null);
	let busy = $state(false);

	async function load() {
		try {
			status = await getGmailStatus(api);
			loadError = null;
		} catch (err) {
			loadError = friendlyLoadError(err, 'Could not read your Gmail link.');
		}
	}

	async function connect() {
		busy = true;
		try {
			navigate(await startGmailConnect(api, returnTo()));
		} catch (err) {
			busy = false;
			toast.error(gmailConnectErrorMessage(err));
		}
	}

	async function disconnect() {
		busy = true;
		try {
			await disconnectGmail(api);
			toast.success('Gmail disconnected.');
			await load();
			onChange?.();
		} catch (err) {
			toast.error(friendlyLoadError(err, 'Could not disconnect Gmail.'));
		} finally {
			busy = false;
		}
	}

	onMount(() => {
		void load();
	});

	/* Google said ok, but the Gmail box on the consent screen is a separate
	   tick; an unticked box comes back as a Calendar-only grant. */
	const scopeMissing = $derived(justConnected && status !== null && !status.connected);
</script>

<div class="flex flex-col gap-3" data-testid="gmail-row">
	{#if loadError}
		<p class="text-destructive text-sm">{loadError}</p>
	{:else if status}
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div class="text-sm">
				<p class={status.connected || status.needsReauth ? 'font-medium' : 'text-muted-foreground'}>
					{gmailStatusLine(status)}
				</p>
				{#if gmailDisconnectNote(status)}
					<p class="text-muted-foreground text-xs">{gmailDisconnectNote(status)}</p>
				{/if}
			</div>
			<div class="flex gap-2">
				{#if status.connected}
					<Button variant="outline" size="sm" disabled={busy} onclick={() => void disconnect()}
						>Disconnect</Button
					>
				{:else}
					<Button size="sm" disabled={busy} onclick={() => void connect()}
						>{status.needsReauth ? 'Reconnect Gmail' : 'Connect Gmail'}</Button
					>
				{/if}
			</div>
		</div>
		{#if scopeMissing}
			<p class="text-destructive text-sm" role="alert">
				Google did not grant Gmail access. Connect again and tick the Gmail box.
			</p>
		{/if}
	{:else}
		<p class="text-muted-foreground text-sm">Loading…</p>
	{/if}
	<p class="text-muted-foreground text-xs">{GMAIL_PRIVACY_LINE}</p>
</div>
