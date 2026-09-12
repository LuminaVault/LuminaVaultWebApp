import { describe, expect, it } from 'vitest';
import { MFA_CHALLENGE_STORAGE_KEY, ME_REFRESH_INTERVAL_MS, postAuthPath } from './auth';

describe('postAuthPath', () => {
	it('routes to home when vault is initialized', () => {
		expect(postAuthPath(true)).toBe('/home');
	});

	it('routes to vault create when vault is not initialized', () => {
		expect(postAuthPath(false)).toBe('/vault/create');
	});

	it('sends a new user through the funnel before asking them to create a vault', () => {
		expect(postAuthPath(false, false)).toBe('/welcome');
	});

	it('skips the funnel once it has been completed', () => {
		expect(postAuthPath(false, true)).toBe('/vault/create');
	});

	it('never shows the funnel to someone who already has a vault', () => {
		// A returning user with an unreadable storage flag must not be dropped
		// into onboarding on the way to their own notes.
		expect(postAuthPath(true, false)).toBe('/home');
	});
});

describe('auth constants', () => {
	it('uses a 5 minute me refresh interval (iOS parity)', () => {
		expect(ME_REFRESH_INTERVAL_MS).toBe(300_000);
	});

	it('stores MFA challenge in session storage key', () => {
		expect(MFA_CHALLENGE_STORAGE_KEY).toBe('lv_mfa_challenge_id');
	});
});
