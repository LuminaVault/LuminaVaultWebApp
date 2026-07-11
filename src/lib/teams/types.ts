export interface TeamSummary {
	id: string;
	name: string;
	role: 'owner' | 'admin' | 'member';
	archivedAt: string | null;
}

export interface VaultSummary {
	id: string;
	teamID: string | null;
	name: string;
	isPersonal: boolean;
	role: 'viewer' | 'editor' | 'admin';
	canUseAI: boolean;
	archivedAt: string | null;
}

export interface VaultMember {
	id: string;
	userID: string;
	username: string;
	email: string;
	role: 'viewer' | 'editor' | 'admin';
	canUseAI: boolean;
}

export interface VaultActivity {
	id: string;
	vaultID: string;
	actorUserID: string | null;
	actorName: string;
	action: string;
	targetType: string;
	targetID: string | null;
	targetTitle: string | null;
	createdAt: string;
}

export interface TeamInvitation {
	id: string;
	teamID: string;
	email: string;
	expiresAt: string;
	token: null;
}
