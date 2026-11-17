import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MFA_CHALLENGE_STORAGE_KEY } from '#lib/types/auth.js';

vi.mock('$app/env', () => ({ browser: true }));

// Two independent maps: sessionStorage and localStorage are distinct stores
// in a real browser, and the refresh token now lives in the latter while the
// MFA challenge stays in the former — a single shared map would let a write
// to one collide with a delete on the other under the same key name.
const sessionStorageMap = new Map<string, string>();
const localStorageMap = new Map<string, string>();

vi.stubGlobal('sessionStorage', {
	getItem: (key: string) => sessionStorageMap.get(key) ?? null,
	setItem: (key: string, value: string) => {
		sessionStorageMap.set(key, value);
	},
	removeItem: (key: string) => {
		sessionStorageMap.delete(key);
	}
});

vi.stubGlobal('localStorage', {
	getItem: (key: string) => localStorageMap.get(key) ?? null,
	setItem: (key: string, value: string) => {
		localStorageMap.set(key, value);
	},
	removeItem: (key: string) => {
		localStorageMap.delete(key);
	}
});

const { session } = await import('#lib/stores/session.svelte.js');

/** The URL a `fetch` call was made with, whichever form it was given in. */
function urlOf(input: RequestInfo | URL): string {
	if (typeof input === 'string') return input;
	return input instanceof URL ? input.href : input.url;
}

/** The request body when it was sent as text, which is all the client sends. */
function textBody(init: RequestInit | undefined): string {
	return typeof init?.body === 'string' ? init.body : '';
}

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' }
	});
}

describe('session auth flows', () => {
	beforeEach(() => {
		sessionStorageMap.clear();
		localStorageMap.clear();
		session.clearLocalSession();
		session.bootstrapComplete = false;
		session.resetApiClient();
		vi.restoreAllMocks();
	});

	it('signIn stores MFA challenge when server requires MFA', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () =>
				jsonResponse({
					access_token: '',
					refresh_token: '',
					user_id: '00000000-0000-4000-8000-000000000001',
					vault_initialized: false,
					mfa_required: true,
					mfa_challenge_id: '00000000-0000-4000-8000-000000000099'
				})
			)
		);

		const result = await session.signIn('user@example.com', 'secret');

		expect(result).toEqual({
			kind: 'mfaRequired',
			challengeId: '00000000-0000-4000-8000-000000000099'
		});
		expect(session.mfaChallengeId).toBe('00000000-0000-4000-8000-000000000099');
		expect(sessionStorageMap.get(MFA_CHALLENGE_STORAGE_KEY)).toBe(
			'00000000-0000-4000-8000-000000000099'
		);
		expect(session.isAuthenticated).toBe(false);
	});

	it('signIn completes session on success', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () =>
				jsonResponse({
					access_token: 'access-123',
					refresh_token: 'refresh-456',
					user_id: '00000000-0000-4000-8000-000000000001',
					email: 'user@example.com',
					vault_initialized: true
				})
			)
		);

		const result = await session.signIn('user@example.com', 'secret');

		expect(result).toEqual({ kind: 'success' });
		expect(session.accessToken).toBe('access-123');
		expect(session.refreshToken).toBe('refresh-456');
		expect(session.vaultInitialized).toBe(true);
		expect(localStorageMap.get('lv_refresh_token')).toBe('refresh-456');
	});

	it('signInWithOAuth exchanges the provider id token and completes the session', async () => {
		let requestedUrl = '';
		let sentBody = '';
		vi.stubGlobal(
			'fetch',
			vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
				requestedUrl = urlOf(input);
				sentBody = textBody(init);
				return jsonResponse({
					access_token: 'google-access',
					refresh_token: 'google-refresh',
					user_id: '00000000-0000-4000-8000-000000000007',
					email: 'user@example.com',
					vault_initialized: true
				});
			})
		);

		await session.signInWithOAuth('google', 'the-id-token');

		expect(requestedUrl).toContain('/v1/auth/oauth/google/exchange');
		// The server decodes camelCase; `id_token` would be dropped silently.
		expect(JSON.parse(sentBody)).toEqual({ idToken: 'the-id-token' });

		expect(session.accessToken).toBe('google-access');
		expect(session.userId).toBe('00000000-0000-4000-8000-000000000007');
		expect(localStorageMap.get('lv_refresh_token')).toBe('google-refresh');
	});

	it('verifyMfa clears challenge and stores tokens', async () => {
		session.mfaChallengeId = '00000000-0000-4000-8000-000000000099';
		sessionStorageMap.set(MFA_CHALLENGE_STORAGE_KEY, '00000000-0000-4000-8000-000000000099');

		vi.stubGlobal(
			'fetch',
			vi.fn(async () =>
				jsonResponse({
					access_token: 'mfa-access',
					refresh_token: 'mfa-refresh',
					user_id: '00000000-0000-4000-8000-000000000001',
					vault_initialized: false
				})
			)
		);

		await session.verifyMfa('123456');

		expect(session.accessToken).toBe('mfa-access');
		expect(session.mfaChallengeId).toBeNull();
		expect(sessionStorageMap.get(MFA_CHALLENGE_STORAGE_KEY)).toBeUndefined();
	});

	it('bootstrap restores session from refresh token', async () => {
		localStorageMap.set('lv_refresh_token', 'stored-refresh');

		const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
			const url = urlOf(input);
			if (url.includes('/v1/auth/refresh')) {
				return jsonResponse({
					access_token: 'restored-access',
					refresh_token: 'stored-refresh',
					user_id: '00000000-0000-4000-8000-000000000001',
					vault_initialized: true
				});
			}
			if (url.includes('/v1/auth/me')) {
				return jsonResponse({
					user_id: '00000000-0000-4000-8000-000000000001',
					email: 'user@example.com'
				});
			}
			return jsonResponse({}, 404);
		});
		vi.stubGlobal('fetch', fetchMock);

		await session.bootstrap();

		expect(session.accessToken).toBe('restored-access');
		expect(session.isAuthenticated).toBe(true);
		expect(fetchMock).toHaveBeenCalled();
		// The server decodes camelCase; snake_case here signed every reload out.
		const refreshCall = fetchMock.mock.calls.find(([input]) =>
			urlOf(input).includes('/v1/auth/refresh')
		) as unknown as [RequestInfo | URL, RequestInit] | undefined;
		expect(JSON.parse(textBody(refreshCall?.[1]))).toEqual({ refreshToken: 'stored-refresh' });
	});

	it('refreshCurrentUserIfNeeded debounces within 5 minutes', async () => {
		session.accessToken = 'token';
		session.userId = '00000000-0000-4000-8000-000000000001';

		const fetchMock = vi.fn(async () =>
			jsonResponse({
				user_id: '00000000-0000-4000-8000-000000000001',
				email: 'user@example.com'
			})
		);
		vi.stubGlobal('fetch', fetchMock);

		await session.refreshCurrentUserIfNeeded(true);
		await session.refreshCurrentUserIfNeeded(false);

		expect(fetchMock).toHaveBeenCalledTimes(1);
	});
});
