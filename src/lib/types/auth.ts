import type { components } from '#lib/types/generated/api';

export type AuthResponse = components['schemas']['AuthResponse'];

/** MFA fields exist on the wire but are missing from OpenAPI AuthResponse — see APIDTOs.swift */
export type LoginAuthResponse = AuthResponse & {
	mfaRequired?: boolean | null;
	mfaChallengeId?: string | null;
};

export type MeResponse = components['schemas']['MeResponse'];
export type VaultStatusResponse = components['schemas']['VaultStatusResponse'];

export type SignInResult = { kind: 'success' } | { kind: 'mfaRequired'; challengeId: string };

export const MFA_CHALLENGE_STORAGE_KEY = 'lv_mfa_challenge_id';
export const ME_REFRESH_INTERVAL_MS = 300_000;

export type PostAuthPath = '/home' | '/vault/create' | '/welcome';

/**
 * Where to send the user after a successful sign-in or session restore.
 *
 * Someone with a vault is a returning user and goes straight to it. Someone
 * without one is new, and sees the onboarding funnel before being asked to
 * create anything — that ordering is the whole point of the funnel, so it
 * cannot be left to each caller to remember.
 *
 * `onboardingCompleted` defaults to true so that a caller who genuinely has no
 * opinion (server-side, or a context with no storage) degrades to the previous
 * behaviour rather than trapping the user in a funnel.
 */
export function postAuthPath(vaultInitialized: boolean, onboardingCompleted = true): PostAuthPath {
	if (vaultInitialized) return '/home';
	return onboardingCompleted ? '/vault/create' : '/welcome';
}
