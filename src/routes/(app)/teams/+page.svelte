<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { SHIPPED } from '#lib/shipped-features.js';
	import { teamsStore } from '#lib/teams/teams.svelte.js';

	let teamName = $state('');
	let vaultName = $state('Shared Knowledge');
	let inviteEmail = $state('');
	let inviteRole = $state('viewer');
	let inviteAI = $state(false);
	let busy = $state(false);

	onMount(() => void teamsStore.load());

	$effect(() => {
		const teamID = teamsStore.activeVault?.teamID;
		if (teamID && teamsStore.activeVault?.role === 'admin') void teamsStore.loadInvitations(teamID);
	});

	async function createTeam() {
		busy = true;
		try {
			await teamsStore.createTeam(teamName, vaultName);
			teamName = '';
		} finally {
			busy = false;
		}
	}

	async function invite() {
		const vault = teamsStore.activeVault;
		if (!vault?.teamID) return;
		busy = true;
		try {
			await teamsStore.invite(vault.teamID, vault.id, inviteEmail, inviteRole, inviteAI);
			inviteEmail = '';
		} finally {
			busy = false;
		}
	}
</script>

<div class="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
	<section class="border-border rounded-2xl border p-6">
		<h2 class="text-xl font-semibold">Create a team</h2>
		<p class="text-muted-foreground mt-1 text-sm">
			Teams share a vault, so everyone works from the same memories.
		</p>
		<div class="mt-6 space-y-3">
			<label class="text-sm" for="team-name">Team name</label>
			<Input id="team-name" bind:value={teamName} />
			<label class="text-sm" for="vault-name">First vault</label>
			<Input id="vault-name" bind:value={vaultName} />
			<Button onclick={createTeam} disabled={busy || teamName.trim().length < 2}>Create team</Button
			>
		</div>
	</section>

	<section class="border-border rounded-2xl border p-6">
		<div class="flex items-center justify-between gap-4">
			<div>
				<h2 class="text-xl font-semibold">{teamsStore.activeVault?.name ?? 'Active vault'}</h2>
				<p class="text-muted-foreground text-sm">
					{teamsStore.activeVault?.role ?? 'viewer'} access
				</p>
			</div>
		</div>

		{#if teamsStore.activeVault?.role === 'admin' && teamsStore.activeVault.teamID}
			{#if SHIPPED.outgoingEmail}
				<div class="mt-6 grid gap-3 sm:grid-cols-2">
					<div class="sm:col-span-2">
						<label class="text-sm" for="invite-email">Invite by email</label>
						<Input id="invite-email" type="email" bind:value={inviteEmail} />
					</div>
					<label class="text-sm" for="invite-role">Vault role</label>
					<select
						id="invite-role"
						class="border-border bg-background rounded-lg border px-3 py-2"
						bind:value={inviteRole}
					>
						<option value="viewer">Viewer</option><option value="editor">Editor</option><option
							value="admin">Admin</option
						>
					</select>
					<label class="flex items-center gap-2 text-sm"
						><input type="checkbox" bind:checked={inviteAI} /> AI access</label
					>
					<div>
						<Button onclick={invite} disabled={busy || !inviteEmail.includes('@')}
							>Send invitation</Button
						>
					</div>
				</div>
			{/if}

			{#if teamsStore.invitations.length > 0}
				<div class="border-border mt-6 border-t pt-5">
					<h3 class="text-sm font-medium">Pending invitations</h3>
					<ul class="mt-3 space-y-2">
						{#each teamsStore.invitations as invitation (invitation.id)}
							<li
								class="border-border flex items-center justify-between gap-3 rounded-lg border p-3"
							>
								<div class="min-w-0">
									<p class="truncate text-sm font-medium">{invitation.email}</p>
									<p class="text-muted-foreground text-xs">
										Expires {new Date(invitation.expiresAt).toLocaleDateString()}
									</p>
								</div>
								<div class="flex gap-2">
									{#if SHIPPED.outgoingEmail}
										<Button
											variant="outline"
											size="sm"
											onclick={() => teamsStore.resendInvitation(invitation)}>Resend</Button
										>
									{/if}
									<Button
										variant="destructive"
										size="sm"
										onclick={() => teamsStore.revokeInvitation(invitation)}>Revoke</Button
									>
								</div>
							</li>
						{/each}
					</ul>
				</div>
			{/if}
		{/if}

		{#if teamsStore.error}<p class="text-destructive mt-4 text-sm" role="alert">
				{teamsStore.error}
			</p>{/if}
	</section>
</div>
