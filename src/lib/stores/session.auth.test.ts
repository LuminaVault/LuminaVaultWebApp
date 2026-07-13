import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MFA_CHALLENGE_STORAGE_KEY } from '$lib/types/auth';

vi.mock('$app/environment', () => ({ browser: true }));

const storage = new Map<string, string>();

vi.stubGlobal('sessionStorage', {
	getItem: (key: string) => storage.get(key) ?? null,
	setItem: (key: string, value: string) => {
		storage.set(key, value);
	},
	removeItem: (key: string) => {
		storage.delete(key);
	}
});

vi.stubGlobal('localStorage', {
	getItem: (key: string) => storage.get(key) ?? null,
	setItem: (key: string, value: string) => {
		storage.set(key, value);
	},
	removeItem: (key: string) => {
		storage.delete(key);
	}
});

const { session } = await import('$lib/stores/session.svelte');

function jsonResponse(body: unknown, status = 200): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json' }
	});
}

describe('session auth flows', () => {
	beforeEach(() => {
		storage.clear();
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
		expect(storage.get(MFA_CHALLENGE_STORAGE_KEY)).toBe('00000000-0000-4000-8000-000000000099');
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
		expect(storage.get('lv_refresh_token')).toBe('refresh-456');
	});

	it('verifyMfa clears challenge and stores tokens', async () => {
		session.mfaChallengeId = '00000000-0000-4000-8000-000000000099';
		storage.set(MFA_CHALLENGE_STORAGE_KEY, '00000000-0000-4000-8000-000000000099');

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
		expect(storage.get(MFA_CHALLENGE_STORAGE_KEY)).toBeUndefined();
	});

	it('bootstrap restores session from refresh token', async () => {
		storage.set('lv_refresh_token', 'stored-refresh');

		const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
			const url = String(input);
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
