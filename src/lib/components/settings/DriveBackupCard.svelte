<script lang="ts">
	/*
	 * "Back up to Google Drive". The card owns its section, so a server without
	 * the feature shows no title either. The page owns the return from Google.
	 */
	import { tick } from 'svelte';
	import { toast } from 'svelte-sonner';
	import StatePanel from '#lib/components/parity/StatePanel.svelte';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Switch } from '#lib/components/ui/switch/index.js';
	import { formatRelativeTime } from '#lib/dashboard/format.js';
	import { formatBytes } from '#lib/parity/format.js';
	import type {
		DriveBackupInterval,
		DriveBackupStatus,
		DriveBackupViewModel
	} from '#lib/settings/drive-backup.svelte.js';

	let {
		vm,
		onRetry,
		navigate = (url: string) => window.location.assign(url)
	}: {
		vm: DriveBackupViewModel;
		/** Load again after a failed load. */
		onRetry: () => void;
		navigate?: (url: string) => void;
	} = $props();

	const uid = $props.id();
	const DESCRIPTION =
		'Lumina saves a full export to a "Lumina Backups" folder in your Google Drive and keeps the last 3. It can only see files it created.';
	const INTERVALS: { days: DriveBackupInterval; label: string }[] = [
		{ days: 1, label: 'Every day' },
		{ days: 7, label: 'Every week' },
		{ days: 30, label: 'Every month' }
	];

	let connectButton = $state<HTMLElement | null>(null);
	/** On the way to Google: stays set until the browser leaves this page. */
	let leaving = $state(false);
	const busy = $derived(vm.isWorking || leaving);

	const problem = $derived.by(() => {
		if (vm.needsReconnect) {
			return "Google stopped accepting Lumina's access. Reconnect Google Drive.";
		}
		if (!vm.status?.connected || vm.isRunPending) return null;
		switch (vm.status.lastStatus) {
			case 'quota':
				return "Your Google Drive is full, so the last backup didn't fit.";
			case 'too_large':
				return 'Your vault is over 4 GB, too large to back up as one file.';
			case 'failed':
				return vm.status.enabled
					? 'The last backup failed. Lumina will try again.'
					: 'The last backup failed.';
			default:
				return null;
		}
	});

	/**
	 * Connected and scheduled, but nothing has run or been queued. A reconnect
	 * gets here when an earlier backup already used this clock hour; the hourly
	 * check starts one in the next.
	 */
	const awaitsFirstBackup = $derived(
		Boolean(vm.status?.connected && vm.status.enabled) &&
			!vm.status?.lastRunAt &&
			!vm.status?.lastOkAt &&
			!vm.isRunPending &&
			!problem
	);

	function lastBackupLine({ lastOkAt, lastBytes }: DriveBackupStatus): string | null {
		if (!lastOkAt) return null;
		const when = formatRelativeTime(lastOkAt).replace('Just now', 'just now');
		// Under a problem with the last run, "last backup" could mean that run.
		const label = problem ? 'Last good backup' : 'Last backup';
		return `${label} ${when}${lastBytes === undefined ? '' : `, ${formatBytes(lastBytes)}`}.`;
	}

	async function connect() {
		const url = await vm.connect();
		if (!url) return;
		leaving = true;
		navigate(url);
	}

	async function runNow() {
		const queued = await vm.runNow();
		if (queued === null) return;
		if (queued) toast.success('Backup started.');
		else {
			toast.info('Lumina already started a backup within the last hour. Try again later.');
		}
	}

	async function disconnect() {
		if (!(await vm.disconnect())) return;
		toast.success('Google Drive disconnected.');
		// The button that had focus is gone; its opposite takes over.
		await tick();
		connectButton?.focus();
	}

	async function pickInterval(select: HTMLSelectElement) {
		const picked = INTERVALS.find(({ days }) => String(days) === select.value);
		if (picked) await vm.setInterval(picked.days);
		// After a failed save the browser would keep showing the new choice.
		if (vm.status) select.value = String(vm.status.intervalDays);
	}
</script>

<!-- Back from Google with the Back button can restore this page as it was left. -->
<svelte:window onpageshow={() => (leaving = false)} />

<!-- Nothing until the server has answered: a 404 must not flash a title first. -->
{#if vm.available && (vm.status || vm.error)}
	<SettingsSection title="Back up to Google Drive" description={DESCRIPTION}>
		{#if vm.status}
			{@const status = vm.status}
			{@const linked = status.connected || vm.needsReconnect}
			{@const lastBackup = lastBackupLine(status)}
			<div class="flex flex-col gap-4 text-sm">
				<div class="flex flex-col gap-1 wrap-anywhere">
					{#if status.connected}
						<p class="font-medium">
							Connected{status.accountEmail ? ` as ${status.accountEmail}` : ''}
						</p>
					{/if}
					{#if problem}
						<p class="text-destructive">{problem}</p>
					{:else if vm.isRunPending}
						<p>A backup is on its way. This can take a few minutes.</p>
					{:else if awaitsFirstBackup}
						<p>No backup yet. Lumina makes the first one within two hours.</p>
					{/if}
					{#if lastBackup}
						<p class="text-muted-foreground">{lastBackup}</p>
					{/if}
				</div>

				{#if linked}
					<div class="flex items-center justify-between gap-4">
						<label for="{uid}-enabled">Back up on a schedule</label>
						<Switch
							id="{uid}-enabled"
							bind:checked={() => status.enabled, (on) => void vm.setEnabled(on)}
							disabled={busy}
						/>
					</div>
					<div class="flex items-center justify-between gap-4">
						<label for="{uid}-interval">How often</label>
						<select
							id="{uid}-interval"
							class="border-input bg-background h-10 rounded-md border px-3"
							value={status.intervalDays}
							onchange={(event) => void pickInterval(event.currentTarget)}
							disabled={busy}
						>
							{#each INTERVALS as { days, label } (days)}
								<option value={days}>{label}</option>
							{/each}
						</select>
					</div>
				{/if}

				{#if vm.error}
					<p class="text-destructive" role="alert">{vm.error}</p>
				{/if}

				<div class="flex flex-wrap gap-2">
					{#if !linked || vm.needsReconnect}
						<Button bind:ref={connectButton} disabled={busy} onclick={() => void connect()}
							>{vm.needsReconnect ? 'Reconnect Google Drive' : 'Connect Google Drive'}</Button
						>
					{/if}
					{#if status.connected}
						<Button variant="outline" disabled={busy} onclick={() => void runNow()}
							>Back up now</Button
						>
					{/if}
					{#if linked}
						<Button
							variant="outline"
							disabled={busy}
							aria-describedby="{uid}-disconnect"
							onclick={() => void disconnect()}>Disconnect</Button
						>
					{/if}
				</div>
				{#if linked}
					<p id="{uid}-disconnect" class="text-muted-foreground text-xs">
						Disconnecting stops backups. Copies already in your Drive stay there.
					</p>
				{/if}
			</div>
		{:else}
			<StatePanel loading={vm.isLoading} error={vm.error} {onRetry} />
		{/if}
	</SettingsSection>
{/if}
