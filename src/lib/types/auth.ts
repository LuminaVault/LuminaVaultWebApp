import type { components } from '$lib/types/generated/api';

export type AuthResponse = components['schemas']['AuthResponse'];

/** MFA fields exist on the wire but are missing from OpenAPI AuthResponse — see APIDTOs.swift */
export type LoginAuthResponse = AuthResponse & {
	mfaRequired?: boolean | null;
	mfaChallengeId?: string | null;
};

export type MeResponse = components['schemas']['MeResponse'];
export type VaultStatusResponse = components['schemas']['VaultStatusResponse'];

export type SignInResult =
	| { kind: 'success' }
	| { kind: 'mfaRequired'; challengeId: string };

export const MFA_CHALLENGE_STORAGE_KEY = 'lv_mfa_challenge_id';
export const ME_REFRESH_INTERVAL_MS = 300_000;

/** Where to send the user after a successful sign-in or session restore. */
export function postAuthPath(vaultInitialized: boolean): '/home' | '/vault/create' {
	return vaultInitialized ? '/home' : '/vault/create';
}
