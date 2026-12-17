<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import {
		MAX_CONNECTION_NAME,
		OAuthConsentViewModel
	} from '#lib/settings/oauth-consent.svelte.js';
	import { session } from '#lib/stores/session.svelte.js';

	const vm = new OAuthConsentViewModel(page.url.searchParams.get('request'));

	onMount(() => void vm.load());
</script>

<!-- Back from the app, some browsers show this page as it was left, buttons off. -->
<svelte:window onpageshow={(event) => event.persisted && void vm.load()} />

<svelte:head>
	<title>Connect an app · LuminaVault</title>
	<meta name="robots" content="noindex" />
</svelte:head>

{#snippet grant(
	id: string,
	label: string,
	detail: string,
	get: () => boolean,
	set: (on: boolean) => void
)}
	<div class="flex items-start justify-between gap-3">
		<div class="text-sm">
			<label class="font-medium" for={id}>{label}</label>
			<span class="text-muted-foreground block" id="{id}-detail">{detail}</span>
		</div>
		<Switch {id} aria-describedby="{id}-detail" disabled={vm.isWorking} bind:checked={get, set} />
	</div>
{/snippet}

{#if vm.problem}
	<h2 class="lv-display text-lg font-semibold">{vm.problem.title}</h2>
	<p class="text-muted-foreground mt-2 text-sm" role="alert">{vm.problem.detail}</p>
	<Button class="mt-4 w-full" variant="outline" href={resolve('home')}>Go to LuminaVault</Button>
{:else if vm.request}
	{@const request = vm.request}
	<div class="flex flex-col gap-6">
		<div>
			<h2 class="lv-display text-lg font-semibold break-words">
				Connect {request.clientName} to your vault?
			</h2>
			<p class="text-muted-foreground mt-2 text-sm">
				It will be able to search and read everything in your vault. After you answer, you go back
				to <strong class="text-foreground break-all">{request.redirectHost}</strong>.
			</p>
			<p class="text-muted-foreground mt-2 text-sm">
				Allow this only if you just started connecting it yourself.
			</p>
			{#if session.email}
				<p class="text-muted-foreground mt-2 text-xs break-all">
					Signed in as {session.email}. Not you? Sign out, then start again from the app.
				</p>
			{/if}
		</div>

		<div class="flex flex-col gap-2">
			<label class="text-sm font-medium" for="consent-name">Name in your settings</label>
			<Input
				id="consent-name"
				maxlength={MAX_CONNECTION_NAME}
				placeholder={request.clientName}
				disabled={vm.isWorking}
				bind:value={vm.name}
			/>
		</div>

		<div class="flex flex-col gap-4">
			{@render grant(
				'consent-writes',
				'Allow changes',
				'Save, correct and delete memories, and update the search index. Off, it can only search and read.',
				() => vm.allowWrites,
				(on) => (vm.allowWrites = on)
			)}
			{@render grant(
				'consent-personal',
				'Health, Calendar & Reminders',
				'Read the kinds of data you allowed in Apple data, and your Google calendar. With Allow changes, also add events and reminders.',
				() => vm.allowPersonalData,
				(on) => (vm.allowPersonalData = on)
			)}
			{#each request.connectedApps as app (app.id)}
				{@render grant(
					`consent-app-${app.id}`,
					app.name,
					`Read from your ${app.name} account, if you have connected it.`,
					() => vm.connectedApps[app.id] ?? false,
					(on) => (vm.connectedApps[app.id] = on)
				)}
			{/each}
		</div>

		{#if vm.error}
			<p class="text-destructive text-sm" role="alert">{vm.error}</p>
		{/if}

		<div class="flex flex-col gap-2">
			<Button class="w-full" disabled={vm.isWorking} onclick={() => void vm.approve()}>Allow</Button
			>
			<Button
				class="w-full"
				variant="outline"
				disabled={vm.isWorking}
				onclick={() => void vm.deny()}>Don't allow</Button
			>
		</div>
		<p class="text-muted-foreground text-xs">
			You can change or disconnect it any time in Settings › Connect your AI assistant.
		</p>
	</div>
{:else if vm.error}
	<p class="text-destructive text-sm" role="alert">{vm.error}</p>
	<Button class="mt-4 w-full" variant="outline" onclick={() => void vm.load()}>Try again</Button>
{:else}
	<p class="text-muted-foreground text-sm">Loading…</p>
{/if}
