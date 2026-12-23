<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { toast } from 'svelte-sonner';
	import DriveBackupCard from '#lib/components/settings/DriveBackupCard.svelte';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import ExportVaultButton from '#lib/components/vault/ExportVaultButton.svelte';
	import {
		createAccountViewModel,
		DELETE_CONFIRMATION_PHRASE
	} from '#lib/settings/account.svelte.js';
	import {
		createDriveBackupViewModel,
		readDriveReturn,
		type DriveReturn
	} from '#lib/settings/drive-backup.svelte.js';
	import { withoutCalendarReturn } from '#lib/settings/google-calendar.js';
	import { session } from '#lib/stores/session.svelte.js';

	const vm = createAccountViewModel();
	const drive = createDriveBackupViewModel();

	// Derived, so a read that changes nothing does not start the wait over.
	const runPending = $derived(drive.isRunPending);
	$effect(() => {
		if (runPending) return untrack(() => drive.watchRun());
	});

	async function openDrive(returned: DriveReturn = null) {
		const message = await drive.open(returned);
		if (message) toast.success(message);
	}

	onMount(() => {
		const returned = readDriveReturn(page.url);
		if (returned) {
			// Out of the address first, so a refresh does not start another backup.
			// Not shallow: that leaves the old URL in the history entry for Back.
			goto(withoutCalendarReturn(page.url), { replace: true, reset: false, state: page.state });
		}
		void openDrive(returned);
	});
</script>

<div class="flex flex-col gap-6 pb-8">
	<header class="flex flex-col gap-3">
		<div>
			<p class="text-muted-foreground mt-1 text-sm">
				Your sign-in details, a full export, and deleting everything.
			</p>
		</div>
	</header>

	<SettingsSection title="Signed in as">
		<dl class="flex flex-col gap-2 text-sm">
			<div class="flex justify-between gap-4">
				<dt class="text-muted-foreground">Email</dt>
				<dd>{session.email ?? '—'}</dd>
			</div>
			<div class="flex justify-between gap-4">
				<dt class="text-muted-foreground">Username</dt>
				<dd>{session.username ?? '—'}</dd>
			</div>
		</dl>

		<a class="text-primary text-sm underline" href={resolve('settings/billing')}>See your plan</a>
	</SettingsSection>

	<SettingsSection
		title="Export everything"
		description="A ZIP of your whole vault — notes, wiki pages, sessions. Yours to keep, readable without this app."
	>
		<ExportVaultButton label="Download my vault" />
	</SettingsSection>

	<DriveBackupCard vm={drive} onRetry={() => void openDrive()} />

	<SettingsSection
		title="Delete this account"
		description="Permanent. Your vault, memories, conversations and settings are erased, and this cannot be undone. Export first if you want a copy."
	>
		<div class="flex flex-col gap-3">
			<label class="flex flex-col gap-1 text-sm">
				<span class="text-muted-foreground"
					>Type <strong>{DELETE_CONFIRMATION_PHRASE}</strong> to confirm</span
				>
				<Input bind:value={vm.confirmation} autocomplete="off" aria-label="Deletion confirmation" />
			</label>
			<label class="flex flex-col gap-1 text-sm">
				<span class="text-muted-foreground"
					>Password (leave blank if you sign in with Apple or Google)</span
				>
				<Input
					type="password"
					bind:value={vm.password}
					autocomplete="current-password"
					aria-label="Password"
				/>
			</label>
			{#if vm.error}
				<p class="text-destructive text-sm" role="alert">{vm.error}</p>
			{/if}
			<Button
				variant="destructive"
				disabled={!vm.canDelete}
				onclick={() => vm.deleteAccount()}
				class="self-start"
			>
				{vm.isDeleting ? 'Deleting…' : 'Delete my account'}
			</Button>
		</div>
	</SettingsSection>
</div>
