<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import { createAgentConnectionsViewModel } from '#lib/settings/agent-connections.svelte.js';
	import {
		AGENT_CLIENT_KINDS,
		agentClientLabel,
		ASSISTANT_EXAMPLES,
		canWrite,
		museMessage,
		SIGN_IN_PRESETS
	} from '#lib/settings/mcp-setup.js';
	import { toast } from 'svelte-sonner';

	const vm = createAgentConnectionsViewModel();

	onMount(() => {
		void vm.load();
		void vm.loadSignIn();
	});

	async function startMuseKey() {
		await vm.prepare('Muse');
		document.getElementById('agent-name')?.focus();
	}

	async function copy(text: string, label: string) {
		try {
			await navigator.clipboard.writeText(text);
			toast.success(`${label} copied.`);
		} catch {
			toast.error('Could not copy.');
		}
	}
</script>

<div class="flex flex-col gap-6 pb-8">
	<header class="flex flex-col gap-3">
		<div>
			<p class="text-muted-foreground mt-1 text-sm">
				Give Claude Code, Codex, Hermes, or any MCP client a key so it can search this vault. A new
				key can only search and read until you allow changes. The key is shown once.
			</p>
		</div>
	</header>

	{#if vm.issued}
		{@const issued = vm.issued}
		<SettingsSection title="Your key — shown once">
			<p class="text-muted-foreground mb-3 text-sm">
				Copy this now. LuminaVault will not show it again. If you lose it, revoke the connection and
				create another.
			</p>
			<pre
				class="border-border bg-muted/30 overflow-auto rounded-lg border p-4 text-xs leading-5">{issued.token}</pre>
			<div class="mt-3 flex flex-wrap gap-2">
				<Button variant="outline" onclick={() => void copy(issued.token, 'Key')}>Copy key</Button>
				<Button variant="outline" onclick={() => void copy(issued.setup.config, 'Command')}
					>Copy {issued.setup.configLabel}</Button
				>
				<Button variant="outline" onclick={() => void copy(issued.setup.prompt, 'Prompt')}
					>Copy prompt</Button
				>
			</div>
			<pre
				class="border-border bg-muted/30 mt-4 overflow-auto rounded-lg border p-4 text-xs leading-5 whitespace-pre-wrap">{issued
					.setup.config}</pre>
			{#if issued.setup.safe}
				<p class="text-muted-foreground mt-4 text-xs">{issued.setup.safeNote}</p>
				<pre
					class="border-border bg-muted/30 mt-2 overflow-auto rounded-lg border p-4 text-xs leading-5 whitespace-pre-wrap">{issued
						.setup.safe}</pre>
			{/if}
			{#if issued.setup.export}
				<pre
					class="border-border bg-muted/30 mt-2 overflow-auto rounded-lg border p-4 text-xs leading-5">{issued
						.setup.export}</pre>
			{/if}
			<div class="mt-4">
				<Button variant="ghost" onclick={() => vm.dismissIssued()}>Done</Button>
			</div>
		</SettingsSection>
	{/if}

	<SettingsSection
		title="What can it do?"
		description="Ask your assistant about your vault in plain words. It looks the answer up in your notes."
	>
		<ul class="flex flex-col gap-2 text-sm">
			{#each ASSISTANT_EXAMPLES as example (example)}
				<li class="border-border bg-muted/30 rounded-lg border px-3 py-2">“{example}”</li>
			{/each}
		</ul>
		<p class="mt-3 text-sm">
			<a class="text-primary underline" href={resolve('connect')}>Full guide</a>
		</p>
	</SettingsSection>

	{#if vm.signInUrl}
		{@const url = vm.signInUrl}
		<SettingsSection
			title="Connect ChatGPT, Gemini or Claude"
			description="These sign in to LuminaVault, so there is no key to copy."
		>
			<div class="flex flex-col gap-3">
				{#each SIGN_IN_PRESETS as preset (preset.id)}
					<details class="border-border rounded-lg border p-3">
						<summary class="cursor-pointer text-sm font-medium">{preset.label}</summary>
						<ol class="text-muted-foreground mt-3 flex list-decimal flex-col gap-2 pl-5 text-sm">
							{#each preset.steps as step (step)}
								<li>{step}</li>
							{/each}
						</ol>
					</details>
				{/each}
				<div class="flex flex-wrap items-center gap-2">
					<code class="border-border bg-muted/30 rounded-lg border px-3 py-2 text-xs break-all"
						>{url}</code
					>
					<Button variant="outline" size="sm" onclick={() => void copy(url, 'Address')}
						>Copy address</Button
					>
				</div>
			</div>
		</SettingsSection>
	{/if}

	{#if vm.preview}
		{@const message = museMessage(vm.preview.url)}
		<SettingsSection
			title="Connect Muse"
			description="Muse builds the connection itself when you ask it to. It needs a key."
		>
			<details class="border-border rounded-lg border p-3">
				<summary class="cursor-pointer text-sm font-medium">Show the steps</summary>
				<ol class="text-muted-foreground mt-3 flex list-decimal flex-col gap-3 pl-5 text-sm">
					<li>
						Create a key named Muse and copy it.
						<div class="mt-2">
							<Button variant="outline" size="sm" onclick={() => void startMuseKey()}
								>Fill in the form below</Button
							>
						</div>
					</li>
					<li>
						Send this to Muse.
						<pre
							class="border-border bg-muted/30 mt-2 rounded-lg border p-3 text-xs leading-5 whitespace-pre-wrap">{message}</pre>
						<div class="mt-2">
							<Button variant="outline" size="sm" onclick={() => void copy(message, 'Message')}
								>Copy message</Button
							>
						</div>
					</li>
					<li>Enter the key only in the secure prompt Muse opens, never in the chat.</li>
				</ol>
			</details>
		</SettingsSection>
	{/if}

	<SettingsSection title="New connection">
		<div class="flex flex-col gap-3">
			<label class="text-sm font-medium" for="agent-name">Name</label>
			<Input id="agent-name" bind:value={vm.nameInput} placeholder="laptop, work desktop" />
			<label class="text-sm font-medium" for="agent-kind">Client</label>
			<select
				id="agent-kind"
				class="border-input bg-background rounded-lg border px-3 py-2 text-sm"
				value={vm.selectedKind}
				onchange={(event) => {
					const value = (event.currentTarget as HTMLSelectElement).value;
					void vm.selectKind(value as (typeof AGENT_CLIENT_KINDS)[number]['id']);
				}}
			>
				{#each AGENT_CLIENT_KINDS as option (option.id)}
					<option value={option.id}>{option.label}</option>
				{/each}
			</select>
			<div class="flex items-start justify-between gap-3">
				<div class="text-sm">
					<label class="font-medium" for="agent-personal">Health, Calendar &amp; Reminders</label>
					<span class="text-muted-foreground block"
						>Let this agent read your Apple Health, Apple and Google calendars and Reminders. Only
						for the kinds of data you allowed in Apple data. Adding events or reminders also needs
						Allow changes.</span
					>
				</div>
				<Switch id="agent-personal" bind:checked={vm.allowPersonalData} />
			</div>
			<div class="flex items-start justify-between gap-3">
				<div class="text-sm">
					<label class="font-medium" for="agent-writes">Allow changes</label>
					<span class="text-muted-foreground block"
						>Let this agent save, correct and delete memories, and update your vault's search index.
						Off, it can only search and read.</span
					>
				</div>
				<Switch id="agent-writes" bind:checked={vm.allowWrites} />
			</div>
			<Button disabled={vm.isWorking} onclick={() => void vm.create()}>Create connection</Button>
		</div>
	</SettingsSection>

	{#if vm.preview && !vm.issued}
		<SettingsSection
			title="Setup preview — {vm.preview.configLabel}"
			description="Placeholder key only. Create a connection to get a real one."
		>
			<pre
				class="border-border bg-muted/30 max-h-56 overflow-auto rounded-lg border p-4 text-xs leading-5 whitespace-pre-wrap">{vm
					.preview.config}</pre>
		</SettingsSection>
	{/if}

	<SettingsSection title="Active keys">
		{#if vm.isLoading && vm.connections.length === 0}
			<p class="text-muted-foreground text-sm">Loading…</p>
		{:else if vm.connections.length === 0}
			<p class="text-muted-foreground text-sm">No agent connections yet.</p>
		{:else}
			<ul class="flex flex-col gap-3">
				{#each vm.connections as connection (connection.id)}
					<li class="border-border flex items-start justify-between gap-4 rounded-lg border p-3">
						<div>
							<p class="text-sm font-medium">{connection.name}</p>
							<p class="text-muted-foreground text-xs">
								{agentClientLabel(connection.clientKind)} · {connection.tokenPrefix}…
							</p>
							<p class="text-muted-foreground text-xs">
								{connection.lastUsedAt ? `Last used ${connection.lastUsedAt}` : 'Never used'}
							</p>
							<div class="mt-2 flex items-center gap-2">
								<Switch
									id="personal-{connection.id}"
									checked={connection.allowPersonalData ?? false}
									disabled={vm.isWorking}
									onCheckedChange={(allow) => void vm.setPersonalData(connection.id, allow)}
								/>
								<label class="text-muted-foreground text-xs" for="personal-{connection.id}"
									>Health, Calendar &amp; Reminders</label
								>
							</div>
							<div class="mt-2 flex items-center gap-2">
								<Switch
									id="writes-{connection.id}"
									checked={canWrite(connection)}
									disabled={vm.isWorking}
									onCheckedChange={(allow) =>
										void vm.setAccess(connection.id, allow ? 'read_write' : 'read')}
								/>
								<label class="text-muted-foreground text-xs" for="writes-{connection.id}"
									>Allow changes</label
								>
							</div>
						</div>
						<Button
							variant="destructive"
							size="sm"
							disabled={vm.isWorking}
							onclick={() => void vm.revoke(connection.id)}>Revoke</Button
						>
					</li>
				{/each}
			</ul>
		{/if}
	</SettingsSection>

	{#if vm.error}
		<p class="text-sm text-red-500">{vm.error}</p>
	{/if}
</div>
