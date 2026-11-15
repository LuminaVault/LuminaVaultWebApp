import { browser } from '$app/env';
import { createApiClient, type ApiClient } from '#lib/api/client.js';
import { APIError, apiErrorMessage, isAPIError } from '#lib/api/errors.js';
import { TokenRefreshCoordinator } from '#lib/api/refresh-coordinator.js';
import { resetGuidedStart } from '#lib/onboarding/guided-start.svelte.js';
import { getEffectiveApiBaseUrl } from '#lib/settings/api-base-url.js';
import { setTelemetryUser, telemetry } from '#lib/telemetry/posthog.js';
import {
	MFA_CHALLENGE_STORAGE_KEY,
	ME_REFRESH_INTERVAL_MS,
	type LoginAuthResponse,
	type MeResponse,
	type SignInResult,
	type VaultStatusResponse
} from '#lib/types/auth.js';
import type { AuthResponse } from '#lib/types/auth.js';
import type { PairingPollResponse, PairingStartResponse } from '#lib/types/pairing.js';

/**
 * The refresh token's home. `localStorage`, not `sessionStorage`: the token is
 * what turns a cold tab into a signed-in one, and a per-tab token meant every
 * new tab and every browser restart dead-ended at /login (audit W-04).
 *
 * The exfiltration argument for `sessionStorage` does not survive contact with
 * the threat model here — an injected script runs in the tab that already holds
 * a live access token, so the CSP `connect-src` allowlist in `src/hooks.server.ts`
 * is the control that matters, not the storage bucket.
 */
export const REFRESH_STORAGE_KEY = 'lv_refresh_token';

/**
 * The same key under `sessionStorage`, read once so a user who is mid-session
 * on the previous build is not signed out by this change shipping.
 * Remove this, and the migration branch in `readPersistedRefreshToken`, once
 * the deploy is a few weeks old.
 */
export const MIGRATION_SOURCE_KEY = REFRESH_STORAGE_KEY;

/** Reads the persisted refresh token, draining the pre-migration location. */
export function readPersistedRefreshToken(): string | null {
	if (!browser) return null;
	try {
		const current = localStorage.getItem(REFRESH_STORAGE_KEY);
		if (current) return current;
		const legacy = sessionStorage.getItem(MIGRATION_SOURCE_KEY);
		if (!legacy) return null;
		localStorage.setItem(REFRESH_STORAGE_KEY, legacy);
		sessionStorage.removeItem(MIGRATION_SOURCE_KEY);
		return legacy;
	} catch {
		// Private mode / blocked site data: behave like a signed-out visitor.
		return null;
	}
}

/** Writes the refresh token, or clears it from both stores when null. */
export function persistRefreshToken(token: string | null): void {
	if (!browser) return;
	try {
		if (token) {
			localStorage.setItem(REFRESH_STORAGE_KEY, token);
		} else {
			localStorage.removeItem(REFRESH_STORAGE_KEY);
		}
		sessionStorage.removeItem(MIGRATION_SOURCE_KEY);
	} catch {
		// Nothing to do — the in-memory session still works for this tab.
	}
}

/**
 * Reads the persisted MFA challenge id. Same shape as
 * `readPersistedRefreshToken`: a browser with site data blocked (private
 * mode, a locked-down profile) throws on a plain `sessionStorage.getItem`
 * call, and this constructs at module load, so an uncaught throw here used
 * to take the whole app down to a white screen rather than degrade.
 */
export function readPersistedMfaChallengeId(): string | null {
	if (!browser) return null;
	try {
		return sessionStorage.getItem(MFA_CHALLENGE_STORAGE_KEY);
	} catch {
		return null;
	}
}

/** Writes the MFA challenge id, or clears it when null. Same tolerance as `persistRefreshToken`. */
export function persistMfaChallengeId(challengeId: string | null): void {
	if (!browser) return;
	try {
		if (challengeId) {
			sessionStorage.setItem(MFA_CHALLENGE_STORAGE_KEY, challengeId);
		} else {
			sessionStorage.removeItem(MFA_CHALLENGE_STORAGE_KEY);
		}
	} catch {
		// Nothing to do — the in-memory challenge id still works for this tab.
	}
}

const sharedRefreshCoordinator = new TokenRefreshCoordinator();

class SessionStore {
	accessToken = $state<string | null>(null);
	refreshToken = $state<string | null>(null);
	userId = $state<string | null>(null);
	email = $state<string | null>(null);
	username = $state<string | null>(null);
	isAdmin = $state(false);
	vaultInitialized = $state(false);
	mfaChallengeId = $state<string | null>(null);
	isHydrated = $state(false);
	bootstrapComplete = $state(false);
	activeVaultId = $state<string | null>(null);

	private lastMeFetchAt: number | null = null;
	private client: ApiClient | null = null;

	constructor() {
		if (browser) {
			this.refreshToken = readPersistedRefreshToken();
			this.mfaChallengeId = readPersistedMfaChallengeId();
		}
	}

	get isAuthenticated(): boolean {
		return Boolean(this.accessToken);
	}

	get api(): ApiClient {
		if (!this.client) {
			this.client = createApiClient({
				baseUrl: getEffectiveApiBaseUrl(),
				tokenProvider: () => this.accessToken,
				vaultProvider: () => this.activeVaultId,
				refreshHandler: () => this.refreshIfNeeded(),
				onAuthFailure: () => {
					void this.signOut();
				},
				onPaymentRequired: () => {
					// Phase 1A stub — paywall UI arrives in a later phase.
				},
				refreshCoordinator: sharedRefreshCoordinator
			});
		}
		return this.client;
	}

	setActiveVault(id: string | null): void {
		this.activeVaultId = id;
		if (!browser) return;
		const key = `lv_active_vault_${this.userId ?? 'anonymous'}`;
		if (id) localStorage.setItem(key, id);
		else localStorage.removeItem(key);
	}

	restoreActiveVault(): void {
		if (!browser) return;
		this.activeVaultId = localStorage.getItem(`lv_active_vault_${this.userId ?? 'anonymous'}`);
	}

	resetApiClient(): void {
		this.client = null;
	}

	private unauthenticatedApi(): ApiClient {
		return createApiClient({ tokenProvider: () => null });
	}

	hydrateFromStorage(): void {
		if (!browser || this.isHydrated) return;
		this.refreshToken = readPersistedRefreshToken();
		this.mfaChallengeId = readPersistedMfaChallengeId();
		this.isHydrated = true;
	}

	async bootstrap(): Promise<void> {
		if (!browser) {
			this.bootstrapComplete = true;
			return;
		}
		if (this.bootstrapComplete) return;

		this.hydrateFromStorage();

		if (this.refreshToken && !this.accessToken) {
			try {
				await this.refreshIfNeeded();
				await this.refreshCurrentUserIfNeeded(true);
			} catch {
				this.clearLocalSession();
			}
		}

		this.bootstrapComplete = true;
	}

	handleAuthSuccess(response: AuthResponse): void {
		this.accessToken = response.accessToken || null;
		this.refreshToken = response.refreshToken ?? null;
		this.userId = response.userId;
		this.email = response.email ?? null;
		this.username = response.username ?? null;
		this.vaultInitialized = response.vaultInitialized;
		this.restoreActiveVault();
		this.clearMfaChallenge();
		// Analytics identity is the opaque user id only — never the email.
		setTelemetryUser(this.userId);
		telemetry.identify(this.userId);

		// Guarded, not unconditional: `handlePairingSuccess` can route an
		// empty-string refresh token through here (`poll.refreshToken ?? ''`,
		// and the field is optional on `PairingPollResponse`). Persisting a
		// falsy token would clear a good one that is already stored — a new
		// unexpected sign-out, which is the bug this whole change exists to
		// remove. Explicit clearing still goes through `clearLocalSession`.
		if (browser && this.refreshToken) {
			persistRefreshToken(this.refreshToken);
		}
	}

	handlePairingSuccess(poll: PairingPollResponse): void {
		if (!poll.approved || !poll.accessToken || !poll.userId) return;
		this.handleAuthSuccess({
			accessToken: poll.accessToken,
			refreshToken: poll.refreshToken ?? '',
			userId: poll.userId,
			email: poll.email,
			expiresIn: poll.expiresIn,
			vaultInitialized: poll.vaultInitialized ?? false
		});
	}

	async signIn(email: string, password: string): Promise<SignInResult> {
		const response = await this.unauthenticatedApi().request<LoginAuthResponse>('/v1/auth/login', {
			method: 'POST',
			body: { email, password },
			requiresAuth: false,
			skipsAuthRefresh: true
		});

		if (response.mfaRequired) {
			const challengeId = response.mfaChallengeId;
			if (!challengeId) {
				throw APIError.decodingFailed(new Error('MFA required but challenge id missing'));
			}
			this.mfaChallengeId = challengeId;
			persistMfaChallengeId(challengeId);
			return { kind: 'mfaRequired', challengeId };
		}

		this.handleAuthSuccess(response);
		return { kind: 'success' };
	}

	/**
	 * `POST /v1/auth/oauth/{provider}/exchange` — hands the provider's id token
	 * to the server, which verifies it against that provider's audience list and
	 * resolves it to an existing account or creates one.
	 *
	 * This is how an account created on the phone with Apple or Google gets onto
	 * the web at all: it has no password, so the email form can never reach it.
	 * The provider must be configured server-side (its client id present in the
	 * audience list) or the exchange comes back 404 "unsupported provider".
	 */
	async signInWithOAuth(provider: 'apple' | 'google', idToken: string): Promise<void> {
		const response = await this.unauthenticatedApi().request<AuthResponse>(
			`/v1/auth/oauth/${provider}/exchange`,
			{
				method: 'POST',
				body: { idToken },
				// `hvJson` would snake_case this to `id_token`, which the server's
				// camelCase decoder drops on the floor — the request then fails as
				// a missing field rather than anything that names the cause.
				bodyEncoding: 'json',
				requiresAuth: false,
				skipsAuthRefresh: true
			}
		);
		this.handleAuthSuccess(response);
	}

	/**
	 * `POST /v1/auth/register` — the server issues tokens straight away, so a
	 * successful call signs the new user in exactly like `signIn` does. The
	 * username is normalised the way `UsernamePolicy` does before sending.
	 */
	async register(email: string, username: string, password: string): Promise<void> {
		const response = await this.unauthenticatedApi().request<AuthResponse>('/v1/auth/register', {
			method: 'POST',
			body: { email, username, password },
			requiresAuth: false,
			skipsAuthRefresh: true
		});
		this.handleAuthSuccess(response);
	}

	/** `POST /v1/auth/forgot-password` — always 204; never reveals whether the email exists. */
	async forgotPassword(email: string): Promise<void> {
		await this.unauthenticatedApi().request<void>('/v1/auth/forgot-password', {
			method: 'POST',
			body: { email },
			requiresAuth: false,
			skipsAuthRefresh: true
		});
	}

	/** `POST /v1/auth/resend-reset` — a fresh code for the same email. */
	async resendReset(email: string): Promise<void> {
		await this.unauthenticatedApi().request<void>('/v1/auth/resend-reset', {
			method: 'POST',
			body: { email },
			requiresAuth: false,
			skipsAuthRefresh: true
		});
	}

	/**
	 * `POST /v1/auth/reset-password` — on success the server revokes every
	 * refresh token and answers with a new session, so the user lands signed in.
	 */
	async resetPassword(email: string, code: string, newPassword: string): Promise<void> {
		const response = await this.unauthenticatedApi().request<Partial<AuthResponse>>(
			'/v1/auth/reset-password',
			{
				method: 'POST',
				body: { email, code, newPassword },
				// The server's decoder is camelCase; `hvJson` would send `new_password`.
				bodyEncoding: 'json',
				requiresAuth: false,
				skipsAuthRefresh: true
			}
		);
		if (response.accessToken && response.userId) {
			this.handleAuthSuccess({
				accessToken: response.accessToken,
				refreshToken: response.refreshToken,
				expiresIn: response.expiresIn,
				userId: response.userId,
				username: response.username,
				email: response.email ?? email,
				vaultInitialized: response.vaultInitialized ?? false
			});
		}
	}

	/** `POST /v1/auth/email/send-verify` — idempotent; a no-op once verified. */
	async sendEmailVerification(email: string): Promise<void> {
		await this.api.request<void>('/v1/auth/email/send-verify', {
			method: 'POST',
			body: { email },
			requiresAuth: this.isAuthenticated,
			skipsAuthRefresh: true
		});
	}

	/** `POST /v1/auth/email/confirm` — 401 when the code is wrong or expired. */
	async confirmEmail(email: string, code: string): Promise<void> {
		await this.api.request<void>('/v1/auth/email/confirm', {
			method: 'POST',
			body: { email, code },
			requiresAuth: this.isAuthenticated,
			skipsAuthRefresh: true
		});
	}

	async verifyMfa(code: string): Promise<void> {
		const challengeId = this.mfaChallengeId;
		if (!challengeId) {
			throw new Error('Missing MFA challenge. Please sign in again.');
		}

		const response = await this.unauthenticatedApi().request<AuthResponse>('/v1/auth/mfa/verify', {
			method: 'POST',
			body: { challengeId, code },
			bodyEncoding: 'json',
			requiresAuth: false,
			skipsAuthRefresh: true
		});

		this.handleAuthSuccess(response);
	}

	async startPairing(): Promise<PairingStartResponse> {
		return this.unauthenticatedApi().request<PairingStartResponse>('/v1/auth/pairing/start', {
			method: 'POST',
			requiresAuth: false,
			skipsAuthRefresh: true
		});
	}

	async pollPairing(pairingId: string): Promise<PairingPollResponse> {
		return this.unauthenticatedApi().request<PairingPollResponse>(`/v1/auth/pairing/${pairingId}`, {
			requiresAuth: false,
			skipsAuthRefresh: true
		});
	}

	async refreshIfNeeded(): Promise<string> {
		const token = this.refreshToken ?? readPersistedRefreshToken();
		if (!token) throw APIError.unauthorized();

		const response = await this.unauthenticatedApi().request<AuthResponse>('/v1/auth/refresh', {
			method: 'POST',
			body: { refreshToken: token },
			// `hvJson` sent `refresh_token`, the server answered 400 "Coding key
			// `refreshToken` not found.", and every reload signed the user out.
			bodyEncoding: 'json',
			requiresAuth: false,
			skipsAuthRefresh: true
		});

		this.handleAuthSuccess(response);
		if (!response.accessToken) throw APIError.unauthorized();
		return response.accessToken;
	}

	async refreshCurrentUserIfNeeded(force = false): Promise<void> {
		if (!this.isAuthenticated) return;

		const now = Date.now();
		if (!force && this.lastMeFetchAt != null && now - this.lastMeFetchAt < ME_REFRESH_INTERVAL_MS) {
			return;
		}

		try {
			const me = await this.api.request<MeResponse>('/v1/auth/me');
			this.lastMeFetchAt = now;
			if (this.userId !== me.userId) this.userId = me.userId;
			if (this.email !== me.email) this.email = me.email;
			if (this.username !== me.username) this.username = me.username;
			this.isAdmin = me.isAdmin;
		} catch (error) {
			if (isAPIError(error) && error.kind === 'unauthorized') return;
			// Network / 5xx — keep stale profile (iOS parity).
		}
	}

	async createVault(): Promise<VaultStatusResponse> {
		const status = await this.api.request<VaultStatusResponse>('/v1/vault/create', {
			method: 'POST',
			body: {}
		});
		this.vaultInitialized = status.initialized;
		return status;
	}

	async signOut(): Promise<void> {
		const refresh = this.refreshToken;
		if (refresh && this.accessToken) {
			try {
				await this.api.request<void>('/v1/auth/logout', {
					method: 'POST',
					body: { refreshToken: refresh },
					bodyEncoding: 'json'
				});
			} catch {
				// Best-effort logout; always clear local session.
			}
		}

		this.clearLocalSession();
	}

	clearLocalSession(): void {
		this.accessToken = null;
		this.refreshToken = null;
		this.userId = null;
		this.email = null;
		this.username = null;
		this.isAdmin = false;
		this.vaultInitialized = false;
		this.activeVaultId = null;
		this.lastMeFetchAt = null;
		this.clearMfaChallenge();
		setTelemetryUser(null);
		telemetry.reset();
		// The guided-start store is module-level so an open step survives
		// navigation. That means it also survives a sign-out unless told not
		// to: without this, the next user on this tab inherits the previous
		// one's dismissal, open step and celebration, and their
		// `card_shown` is swallowed by the old session's once-per-session memo.
		resetGuidedStart();

		if (browser) {
			persistRefreshToken(null);
		}
	}

	private clearMfaChallenge(): void {
		this.mfaChallengeId = null;
		persistMfaChallengeId(null);
	}

	formatError(error: unknown): string {
		if (isAPIError(error)) return apiErrorMessage(error);
		if (error instanceof Error) return error.message;
		return 'Something went wrong.';
	}
}

export const session = new SessionStore();
