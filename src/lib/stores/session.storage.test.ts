/**
 * Where the refresh token lives.
 *
 * It used to live in `sessionStorage`, which is per-tab: a stranger who
 * opened a second tab — or closed the browser and came back — was silently
 * signed out (audit W-04). It lives in `localStorage` now. The MFA challenge
 * deliberately stays per-tab: it is a seconds-long handoff inside one flow,
 * and widening it would let a stale challenge leak into a new tab.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

// The `server` vitest project runs in node, where `browser` is false and every
// storage function would be a no-op. These tests are about what the browser
// path does, so it is forced on.
vi.mock('$app/environment', () => ({ browser: true }));

import {
	MIGRATION_SOURCE_KEY,
	REFRESH_STORAGE_KEY,
	persistRefreshToken,
	readPersistedRefreshToken,
	session
} from './session.svelte';

class MemoryStorage implements Storage {
	private map = new Map<string, string>();
	get length() {
		return this.map.size;
	}
	clear() {
		this.map.clear();
	}
	getItem(key: string) {
		return this.map.get(key) ?? null;
	}
	key(index: number) {
		return [...this.map.keys()][index] ?? null;
	}
	removeItem(key: string) {
		this.map.delete(key);
	}
	setItem(key: string, value: string) {
		this.map.set(key, value);
	}
}

beforeEach(() => {
	vi.stubGlobal('localStorage', new MemoryStorage());
	vi.stubGlobal('sessionStorage', new MemoryStorage());
	session.clearLocalSession();
	session.resetApiClient();
});

describe('refresh token persistence', () => {
	it('writes the refresh token to localStorage, not sessionStorage', () => {
		persistRefreshToken('refresh-abc');
		expect(localStorage.getItem(REFRESH_STORAGE_KEY)).toBe('refresh-abc');
		expect(sessionStorage.getItem(REFRESH_STORAGE_KEY)).toBeNull();
	});

	it('clears both stores when signing out', () => {
		sessionStorage.setItem(MIGRATION_SOURCE_KEY, 'stale-from-an-old-tab');
		persistRefreshToken('refresh-abc');
		persistRefreshToken(null);
		expect(localStorage.getItem(REFRESH_STORAGE_KEY)).toBeNull();
		expect(sessionStorage.getItem(MIGRATION_SOURCE_KEY)).toBeNull();
	});

	it('migrates a token left in sessionStorage by the previous build', () => {
		sessionStorage.setItem(MIGRATION_SOURCE_KEY, 'refresh-from-old-build');
		expect(readPersistedRefreshToken()).toBe('refresh-from-old-build');
		// Migration is a move, not a copy: the tab-scoped copy must not linger.
		expect(localStorage.getItem(REFRESH_STORAGE_KEY)).toBe('refresh-from-old-build');
		expect(sessionStorage.getItem(MIGRATION_SOURCE_KEY)).toBeNull();
	});

	it('prefers the localStorage value when both exist', () => {
		localStorage.setItem(REFRESH_STORAGE_KEY, 'current');
		sessionStorage.setItem(MIGRATION_SOURCE_KEY, 'stale');
		expect(readPersistedRefreshToken()).toBe('current');
	});

	it('returns null when nothing is stored', () => {
		expect(readPersistedRefreshToken()).toBeNull();
	});
});

/** Every accessor throws, the way `localStorage`/`sessionStorage` do in a
 * browser with site data blocked (a locked-down profile, some private-mode
 * configurations) rather than simply being empty. */
class ThrowingStorage implements Storage {
	get length(): number {
		throw new Error('storage blocked');
	}
	clear(): void {
		throw new Error('storage blocked');
	}
	getItem(): string | null {
		throw new Error('storage blocked');
	}
	key(): string | null {
		throw new Error('storage blocked');
	}
	removeItem(): void {
		throw new Error('storage blocked');
	}
	setItem(): void {
		throw new Error('storage blocked');
	}
}

describe('constructing the session store in a storage-blocked browser', () => {
	// `export const session = new SessionStore()` runs at module load, so a
	// throwing storage accessor inside the constructor takes down the whole
	// module — and every page that imports it — rather than degrading to a
	// signed-out session. This has to import the module fresh (with the
	// throwing storage already stubbed in) to exercise that module-load path;
	// the `session` singleton imported at the top of this file is already
	// constructed against the MemoryStorage stubs above.
	it('does not throw when sessionStorage and localStorage both throw on every call', async () => {
		vi.stubGlobal('localStorage', new ThrowingStorage());
		vi.stubGlobal('sessionStorage', new ThrowingStorage());
		vi.resetModules();

		const mod = await import('./session.svelte');

		expect(mod.session.refreshToken).toBeNull();
		expect(mod.session.mfaChallengeId).toBeNull();
	});
});

describe('a falsy refresh token from an auth response must not erase a stored one', () => {
	// Regression: `handlePairingSuccess` passes `refreshToken: poll.refreshToken ?? ''`
	// (`PairingPollResponse.refreshToken` is optional), so an approved pairing
	// whose payload omits a refresh token reaches `handleAuthSuccess` with
	// `this.refreshToken === ''`. Persisting that unconditionally would clear
	// whatever good token this browser already had — a new unexpected
	// sign-out, which is the bug this whole change exists to remove.
	it('leaves the stored refresh token alone when a pairing payload omits one', () => {
		localStorage.setItem(REFRESH_STORAGE_KEY, 'already-stored');

		session.handlePairingSuccess({
			approved: true,
			accessToken: 'new-access-token',
			userId: 'user-1',
			vaultInitialized: true
			// refreshToken deliberately omitted
		});

		expect(localStorage.getItem(REFRESH_STORAGE_KEY)).toBe('already-stored');
	});

	it('clearLocalSession still clears the stored token via an explicit null', () => {
		localStorage.setItem(REFRESH_STORAGE_KEY, 'already-stored');
		session.refreshToken = 'already-stored';

		session.clearLocalSession();

		expect(localStorage.getItem(REFRESH_STORAGE_KEY)).toBeNull();
	});
});
