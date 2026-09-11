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
	readPersistedRefreshToken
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
