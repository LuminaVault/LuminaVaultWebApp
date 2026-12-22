import { session } from '#lib/stores/session.svelte.js';
import type {
	TeamInvitation,
	TeamSummary,
	VaultActivity,
	VaultMember,
	VaultSummary
} from './types';

class TeamsStore {
	teams = $state<TeamSummary[]>([]);
	vaults = $state<VaultSummary[]>([]);
	members = $state<VaultMember[]>([]);
	activity = $state<VaultActivity[]>([]);
	invitations = $state<TeamInvitation[]>([]);
	isLoading = $state(false);
	error = $state<string | null>(null);
	/** Whose teams these are. The store outlives a sign-out; the next person must not see them. */
	#loadedFor: string | null = null;

	get activeVault(): VaultSummary | undefined {
		return (
			this.vaults.find((vault) => vault.id === session.activeVaultId) ??
			this.vaults.find((vault) => vault.isPersonal)
		);
	}

	/** In a team, or able to open a team vault. Decides whether Teams is in the nav. */
	get inTeam(): boolean {
		return this.teams.length > 0 || this.vaults.some((vault) => !vault.isPersonal);
	}

	async load(): Promise<void> {
		const owner = session.userId;
		if (owner !== this.#loadedFor) {
			this.#loadedFor = owner;
			this.teams = [];
			this.vaults = [];
			this.members = [];
			this.activity = [];
			this.invitations = [];
		}
		this.isLoading = true;
		try {
			const [teams, vaults] = await Promise.all([
				session.api.request<TeamSummary[]>('/v1/teams'),
				session.api.request<VaultSummary[]>('/v1/vaults')
			]);
			if (session.userId !== owner) return;
			this.teams = teams;
			this.vaults = vaults;
			if (!this.activeVault)
				session.setActiveVault(vaults.find((vault) => vault.isPersonal)?.id ?? null);
			this.error = null;
		} catch (error) {
			if (session.userId !== owner) return;
			this.error = error instanceof Error ? error.message : 'Could not load team vaults.';
		} finally {
			this.isLoading = false;
		}
	}

	selectVault(id: string): void {
		session.setActiveVault(id);
	}

	async createTeam(name: string, vaultName: string): Promise<void> {
		const team = await session.api.request<TeamSummary>('/v1/teams', {
			method: 'POST',
			body: { name }
		});
		const vault = await session.api.request<VaultSummary>(`/v1/teams/${team.id}/vaults`, {
			method: 'POST',
			body: { name: vaultName }
		});
		await this.load();
		this.selectVault(vault.id);
	}

	async loadMembers(vaultId: string): Promise<void> {
		this.members = await session.api.request<VaultMember[]>(`/v1/vaults/${vaultId}/members`);
	}

	async updateMember(vaultId: string, member: VaultMember): Promise<void> {
		const updated = await session.api.request<VaultMember>(
			`/v1/vaults/${vaultId}/members/${member.userID}`,
			{ method: 'PUT', body: { role: member.role, canUseAI: member.canUseAI } }
		);
		this.members = this.members.map((value) => (value.id === updated.id ? updated : value));
	}

	async invite(
		teamId: string,
		vaultId: string,
		email: string,
		role: string,
		canUseAI: boolean
	): Promise<void> {
		await session.api.request(`/v1/teams/${teamId}/invitations`, {
			method: 'POST',
			body: { email, vaultGrants: { [vaultId]: { role, canUseAI } } }
		});
		await this.loadInvitations(teamId);
	}

	async loadInvitations(teamId: string): Promise<void> {
		this.invitations = await session.api.request<TeamInvitation[]>(
			`/v1/teams/${teamId}/invitations`
		);
	}

	async resendInvitation(invitation: TeamInvitation): Promise<void> {
		const updated = await session.api.request<TeamInvitation>(
			`/v1/teams/${invitation.teamID}/invitations/${invitation.id}/resend`,
			{ method: 'POST' }
		);
		this.invitations = this.invitations.map((value) => (value.id === updated.id ? updated : value));
	}

	async revokeInvitation(invitation: TeamInvitation): Promise<void> {
		await session.api.request(`/v1/teams/${invitation.teamID}/invitations/${invitation.id}`, {
			method: 'DELETE'
		});
		this.invitations = this.invitations.filter((value) => value.id !== invitation.id);
	}

	async loadActivity(vaultId: string): Promise<void> {
		this.activity = await session.api.request<VaultActivity[]>(`/v1/vaults/${vaultId}/activity`);
	}
}

export const teamsStore = new TeamsStore();
