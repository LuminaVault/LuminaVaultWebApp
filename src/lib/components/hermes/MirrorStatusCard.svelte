<script lang="ts">
	// What LuminaVault has copied from the user's own Hermes, and the actions
	// that keep the two in step. Mounted under Settings › Hermes once a Hermes
	// of the user's own is connected; the view model owns every state.
	import { onMount } from 'svelte';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import MetricTile from '#lib/components/parity/MetricTile.svelte';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { formatRelativeTime } from '#lib/dashboard/format.js';
	import {
		createHermesMirrorViewModel,
		type HermesMirrorViewModel
	} from '#lib/settings/hermes-mirror.svelte.js';
	import type {
		HermesMirrorSyncStatus,
		HermesMirrorTransportKind,
		HermesMirrorVaultState
	} from '#lib/api/hermes-mirror.js';

	let { vm = createHermesMirrorViewModel() }: { vm?: HermesMirrorViewModel } = $props();

	onMount(() => {
		void vm.load();
	});

	const TRANSPORT_LABEL: Record<HermesMirrorTransportKind, string> = {
		remote: 'Your Hermes',
		managed: 'Managed Hermes',
		none: 'Not linked'
	};

	const SYNC_LABEL: Record<HermesMirrorSyncStatus, string> = {
		never: 'Never synced',
		ok: 'Up to date',
		partial: 'Partly synced',
		failed: 'Failed'
	};

	const VAULT_LABEL: Record<HermesMirrorVaultState, string> = {
		absent: 'No vault on Hermes',
		detected: 'Found, not imported',
		created: 'Created by LuminaVault',
		imported: 'Imported'
	};

	function syncBadgeVariant(
		status: HermesMirrorSyncStatus
	): 'secondary' | 'outline' | 'destructive' {
		if (status === 'ok') return 'secondary';
		if (status === 'never') return 'outline';
		return 'destructive';
	}
</script>

<SettingsSection
	title="Hermes mirror"
	description="Skills, scheduled jobs and the knowledge vault on your Hermes, copied into LuminaVault."
>
	{#if vm.viewState.kind === 'loading'}
		<p class="text-muted-foreground text-sm" aria-busy="true">Loading…</p>
	{:else if vm.viewState.kind === 'unlinked'}
		<p class="text-muted-foreground text-sm">
			Connect your own Hermes above to mirror its skills, jobs and vault here.
		</p>
	{:else if vm.viewState.kind === 'error'}
		<p class="text-destructive text-sm" role="alert">{vm.viewState.message}</p>
		<div>
			<Button variant="outline" size="sm" onclick={() => void vm.load()}>Retry</Button>
		</div>
	{:else}
		{@const status = vm.viewState.status}
		{@const issue = vm.dashboardIssue}

		{#if issue}
			<div
				class="border-destructive/40 bg-destructive/10 flex flex-col gap-1 rounded-lg border p-4"
				role="alert"
				data-testid="mirror-dashboard-issue"
			>
				<p class="text-destructive text-sm font-medium">{issue.title}</p>
				<p class="text-muted-foreground text-sm">{issue.hint}</p>
			</div>
		{/if}

		<dl class="grid gap-2 text-sm">
			<div class="flex justify-between gap-4">
				<dt class="text-muted-foreground">Connected through</dt>
				<dd>{TRANSPORT_LABEL[status.transport]}</dd>
			</div>
			<div class="flex justify-between gap-4">
				<dt class="text-muted-foreground">Last sync</dt>
				<dd class="flex items-center gap-2">
					<span>{formatRelativeTime(status.lastSyncAt)}</span>
					<Badge variant={syncBadgeVariant(status.lastStatus)}
						>{SYNC_LABEL[status.lastStatus]}</Badge
					>
				</dd>
			</div>
			{#if status.lastError && status.lastStatus !== 'ok'}
				<div class="flex justify-between gap-4">
					<dt class="text-muted-foreground">Last problem</dt>
					<dd class="text-right font-mono text-xs">{status.lastError}</dd>
				</div>
			{/if}
			<div class="flex justify-between gap-4">
				<dt class="text-muted-foreground">Knowledge vault</dt>
				<dd class="text-right">
					{VAULT_LABEL[status.vaultState]}
					{#if status.vaultPath}
						<span class="text-muted-foreground block font-mono text-xs">{status.vaultPath}</span>
					{/if}
				</dd>
			</div>
			<div class="flex justify-between gap-4">
				<dt class="text-muted-foreground">Nightly compile</dt>
				<dd>{vm.hasCompileJob ? 'Installed on your Hermes' : 'Not installed'}</dd>
			</div>
		</dl>

		<div class="grid gap-3 sm:grid-cols-4">
			<MetricTile label="Skills" value={status.skillsCount} />
			<MetricTile label="Jobs" value={status.jobsCount} />
			<MetricTile label="Vault files" value={status.vaultFilesCount} />
			<MetricTile label="Sessions imported" value={status.sessionsImported} />
		</div>

		<div class="flex flex-col gap-3">
			<div class="flex flex-wrap gap-2">
				<Button variant="outline" disabled={vm.isBusy} onclick={() => void vm.sync()}>
					{vm.busy === 'sync' ? 'Syncing…' : 'Sync now'}
				</Button>

				{#if status.vaultState === 'absent'}
					<Button disabled={vm.isBusy || !vm.canWrite} onclick={() => void vm.createVault()}>
						{vm.busy === 'createVault' ? 'Creating…' : 'Create vault on my Hermes'}
					</Button>
				{:else}
					<Button
						variant={status.vaultState === 'detected' ? 'default' : 'outline'}
						disabled={vm.isBusy || !vm.canWrite}
						onclick={() => void vm.importVault()}
					>
						{#if vm.busy === 'importVault'}
							Importing…
						{:else if status.vaultState === 'detected'}
							Import vault
						{:else}
							Import vault again
						{/if}
					</Button>
				{/if}

				<Button
					variant="outline"
					disabled={vm.isBusy || !vm.canWrite}
					onclick={() => void vm.importSessions()}
				>
					{vm.busy === 'importSessions' ? 'Importing…' : 'Import past sessions'}
				</Button>

				{#if !vm.hasCompileJob}
					<Button
						variant="outline"
						disabled={vm.isBusy || !vm.canWrite}
						onclick={() => void vm.installCompile()}
					>
						{vm.busy === 'installCompile' ? 'Installing…' : 'Install nightly compile'}
					</Button>
				{/if}
			</div>

			{#if status.vaultState === 'absent'}
				<div class="flex flex-col gap-2 sm:flex-row sm:items-end">
					<div class="flex flex-1 flex-col gap-1">
						<label class="text-sm font-medium" for="mirror-vault-path"
							>Or import an existing vault</label
						>
						<Input
							id="mirror-vault-path"
							bind:value={vm.vaultPathInput}
							placeholder="/home/hermes/knowledge"
							autocomplete="off"
							disabled={vm.isBusy || !vm.canWrite}
						/>
						<p class="text-muted-foreground text-xs">
							Absolute path on the Hermes host. Markdown files under it are copied into this vault.
						</p>
					</div>
					<Button
						variant="outline"
						disabled={vm.isBusy || !vm.canWrite || vm.vaultPathInput.trim().length === 0}
						onclick={() => void vm.importVault()}
					>
						{vm.busy === 'importVault' ? 'Importing…' : 'Import from path'}
					</Button>
				</div>
			{/if}

			{#if !vm.canWrite}
				<p class="text-muted-foreground text-xs">
					Vault, session and job actions need a dashboard that accepts the token. Sync still reads
					skills through the API server.
				</p>
			{/if}

			<!-- Always in the DOM so assistive tech hears the result of an action. -->
			<div aria-live="polite" data-testid="mirror-notice">
				{#if vm.notice}
					<p
						class="text-sm {vm.notice.tone === 'error' ? 'text-destructive' : ''}"
						role={vm.notice.tone === 'error' ? 'alert' : 'status'}
					>
						{vm.notice.message}
					</p>
				{/if}
			</div>
		</div>
	{/if}
</SettingsSection>
