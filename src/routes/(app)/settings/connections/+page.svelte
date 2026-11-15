<script lang="ts">
	import { SHIPPED } from '#lib/shipped-features.js';
	import { resolveRoute } from '#lib/navigation/resolve-route.js';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import type { Path } from '$app/types';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { createConnectionsViewModel } from '#lib/settings/connections.svelte.js';
	import {
		connectionHealthClass,
		connectionHealthLabel,
		connectionHealthTone,
		type ConnectionSummaryDTO
	} from '#lib/settings/types.js';
	import { RefreshCcw } from '@lucide/svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { session } from '#lib/stores/session.svelte.js';
	import { friendlyLoadError } from '#lib/dashboard/format.js';
	import { toast } from 'svelte-sonner';
	import {
		disconnectCalendar,
		getCalendarStatus,
		readCalendarReturn,
		startCalendarConnect,
		withoutCalendarReturn,
		type CalendarStatus
	} from '#lib/settings/google-calendar.js';
	import { gmailReturnTo, readGmailReturn } from '#lib/settings/gmail.js';
	import GmailConnectionRow from '#lib/components/settings/GmailConnectionRow.svelte';
	import LocationRow from '#lib/components/settings/LocationRow.svelte';

	const vm = createConnectionsViewModel();

	let calendar = $state<CalendarStatus | null>(null);
	let calendarError = $state<string | null>(null);
	let calendarBusy = $state(false);
	/** Bumped to re-read the Gmail row after a Calendar change on the shared grant. */
	let gmailKey = $state(0);
	/** This load is Google handing a successful Gmail connect back. */
	let gmailJustConnected = $state(false);

	async function loadCalendar() {
		try {
			calendar = await getCalendarStatus(session.api);
			calendarError = null;
		} catch (err) {
			calendarError = friendlyLoadError(err, 'Could not read your Google Calendar link.');
		}
	}

	async function connectCalendar() {
		calendarBusy = true;
		try {
			// Come back to this page, minus any earlier result.
			const returnTo = new URL(withoutCalendarReturn(page.url), page.url.origin).href;
			window.location.assign(await startCalendarConnect(session.api, returnTo));
		} catch (err) {
			calendarBusy = false;
			toast.error(friendlyLoadError(err, 'Could not start the Google sign-in.'));
		}
	}

	async function unlinkCalendar() {
		calendarBusy = true;
		try {
			await disconnectCalendar(session.api);
			toast.success('Google Calendar disconnected.');
			await loadCalendar();
			gmailKey += 1;
		} catch (err) {
			toast.error(friendlyLoadError(err, 'Could not disconnect Google Calendar.'));
		} finally {
			calendarBusy = false;
		}
	}

	onMount(() => {
		void vm.load();
		const result = readCalendarReturn(page.url);
		const gmailResult = readGmailReturn(page.url);
		if (result) {
			if (result.ok) toast.success('Google Calendar connected.');
			else toast.error(result.message);
		}
		if (gmailResult) {
			if (gmailResult.ok) toast.success('Gmail connected.');
			else toast.error(gmailResult.message);
			gmailJustConnected = gmailResult.ok;
		}
		if (result || gmailResult) {
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- same page, query stripped
			goto(withoutCalendarReturn(page.url), { shallow: true, replace: true, state: page.state });
		}
		void loadCalendar();
	});

	function hrefFor(connection: ConnectionSummaryDTO): Path | null {
		switch (connection.actionHint) {
			case 'configure_provider':
				return 'settings/intelligence';
			case 'configure_hermes':
				return SHIPPED.bringYourOwnHermes ? 'settings/hermes' : null;
			case 'configure_gateway':
				return SHIPPED.messagingGateways ? 'settings/gateways' : null;
			case 'open_server_settings':
				return 'settings/server';
			case 'view_diagnostics':
				return 'settings/diagnostics';
			default:
				return null;
		}
	}
</script>

<div class="flex flex-col gap-6 pb-8">
	<header class="flex flex-col gap-3">
		<div class="flex items-start justify-between gap-4">
			<div>
				<p class="text-muted-foreground mt-1 text-sm">
					All account, provider, gateway, and server links.
				</p>
			</div>
			<Button
				variant="outline"
				size="sm"
				class="gap-2"
				disabled={vm.isTesting}
				onclick={() => void vm.testAll()}
			>
				<RefreshCcw class="size-4" />
				{vm.isTesting ? 'Testing' : 'Test all'}
			</Button>
		</div>
	</header>

	{#if vm.isLoading && vm.connections.length === 0}
		<p class="text-muted-foreground text-sm">Loading…</p>
	{:else}
		<SettingsSection title="Status">
			<div class="flex flex-col divide-y divide-border/70">
				{#each vm.connections as connection (connection.id)}
					{@const href = hrefFor(connection)}
					{#if href}
						<a
							href={resolveRoute(href)}
							class="flex items-start gap-3 py-3 transition-colors hover:text-primary"
						>
							<span class="lv-status-lumen mt-1 {connectionHealthTone(connection.health)}"></span>
							<div class="min-w-0 flex-1">
								<div class="flex items-center justify-between gap-3">
									<p class="truncate text-sm font-medium">{connection.title}</p>
									<span
										class="rounded-full border px-2 py-0.5 text-xs {connectionHealthClass(
											connection.health
										)}"
									>
										{connectionHealthLabel(connection.health)}
									</span>
								</div>
								{#if connection.subtitle}
									<p class="text-muted-foreground mt-1 text-xs">{connection.subtitle}</p>
								{/if}
								{#if connection.statusDetail}
									<p class="text-muted-foreground mt-1 text-xs">{connection.statusDetail}</p>
								{/if}
							</div>
						</a>
					{:else}
						<div class="flex items-start gap-3 py-3">
							<span class="lv-status-lumen mt-1 {connectionHealthTone(connection.health)}"></span>
							<div class="min-w-0 flex-1">
								<div class="flex items-center justify-between gap-3">
									<p class="truncate text-sm font-medium">{connection.title}</p>
									<span
										class="rounded-full border px-2 py-0.5 text-xs {connectionHealthClass(
											connection.health
										)}"
									>
										{connectionHealthLabel(connection.health)}
									</span>
								</div>
								{#if connection.subtitle}
									<p class="text-muted-foreground mt-1 text-xs">{connection.subtitle}</p>
								{/if}
								{#if connection.statusDetail}
									<p class="text-muted-foreground mt-1 text-xs">{connection.statusDetail}</p>
								{/if}
							</div>
						</div>
					{/if}
				{/each}
			</div>
		</SettingsSection>

		<SettingsSection
			title="Google Calendar"
			description="Lets LuminaVault and your agents read your Google events and add new ones."
		>
			{#if calendarError}
				<p class="text-destructive text-sm">{calendarError}</p>
			{:else if calendar}
				<div class="flex flex-wrap items-center justify-between gap-3">
					<div class="text-sm">
						{#if calendar.connected}
							<p class="font-medium">
								Connected{calendar.accountEmail ? ` as ${calendar.accountEmail}` : ''}
							</p>
							{#if calendar.lastSyncedAt}
								<p class="text-muted-foreground text-xs">
									Last synced {new Date(calendar.lastSyncedAt).toLocaleString()}
								</p>
							{/if}
						{:else if calendar.needsReauth}
							<p class="font-medium">Access expired — reconnect to keep syncing.</p>
						{:else}
							<p class="text-muted-foreground">Not connected.</p>
						{/if}
					</div>
					<div class="flex gap-2">
						{#if calendar.connected}
							<Button
								variant="outline"
								size="sm"
								disabled={calendarBusy}
								onclick={() => void unlinkCalendar()}>Disconnect</Button
							>
						{:else}
							<Button size="sm" disabled={calendarBusy} onclick={() => void connectCalendar()}
								>{calendar.needsReauth ? 'Reconnect' : 'Connect Google Calendar'}</Button
							>
						{/if}
					</div>
				</div>
			{:else}
				<p class="text-muted-foreground text-sm">Loading…</p>
			{/if}
		</SettingsSection>

		<SettingsSection
			title="Gmail"
			description="Lets Hermie mention what needs a look in your inbox, in the morning briefing and when you ask."
		>
			{#key gmailKey}
				<GmailConnectionRow
					api={session.api}
					returnTo={() => gmailReturnTo(page.url)}
					justConnected={gmailJustConnected}
					onChange={() => void loadCalendar()}
				/>
			{/key}
		</SettingsSection>

		<SettingsSection
			title="Location for scheduled tasks"
			description="The last place your phone shared, used by jobs that run while it sleeps."
		>
			<LocationRow api={session.api} />
		</SettingsSection>

		<SettingsSection title="BYOK tip">
			<p class="text-muted-foreground text-sm">
				Bringing your own keys? An
				<span class="text-foreground font-medium">OpenRouter</span>
				key is the easiest start — one key unlocks many models, which is best for

				<a href={resolve('router')} class="text-primary hover:underline">Auto (Smart) routing</a>

				. Add it under

				<a href={resolve('settings/intelligence')} class="text-primary hover:underline"
					>Intelligence</a
				>

				.
			</p>
		</SettingsSection>
	{/if}

	{#if vm.error}
		<p class="text-destructive text-sm" role="alert">{vm.error}</p>
	{/if}
</div>
