import { afterEach, describe, expect, it, vi } from 'vitest';
import { isInternalPath, keepForAfterVault, redirectQuery, takeAfterVault } from './return-to';

describe('isInternalPath', () => {
	it.each(['/home', '/oauth/consent?request=1', '/vault#x'])('takes %s', (path) => {
		expect(isInternalPath(path)).toBe(true);
	});

	it.each([
		null,
		'',
		'home',
		'//example.com',
		'/\\example.com',
		'/\t/example.com',
		'https://example.com'
	])('refuses %s', (path) => {
		expect(isInternalPath(path)).toBe(false);
	});
});

describe('redirectQuery', () => {
	it('keeps the query of the page someone was on', () => {
		const query = redirectQuery('/oauth/consent?request=A1&x=2');
		expect(new URLSearchParams(query).get('redirect')).toBe('/oauth/consent?request=A1&x=2');
	});

	it('carries nothing that leaves the site', () => {
		expect(redirectQuery('//example.com')).toBe('');
		expect(redirectQuery(null)).toBe('');
	});
});

describe('the destination kept until the vault exists', () => {
	afterEach(() => vi.unstubAllGlobals());

	function stubStorage() {
		const items = new Map<string, string>();
		vi.stubGlobal('sessionStorage', {
			getItem: (key: string) => items.get(key) ?? null,
			setItem: (key: string, value: string) => void items.set(key, value),
			removeItem: (key: string) => void items.delete(key)
		});
	}

	it('is handed out once', () => {
		stubStorage();
		keepForAfterVault('/oauth/consent?request=1');
		expect(takeAfterVault()).toBe('/oauth/consent?request=1');
		expect(takeAfterVault()).toBeNull();
	});

	it('is forgotten by a later sign-in that has none', () => {
		stubStorage();
		keepForAfterVault('/oauth/consent?request=1');
		keepForAfterVault(null);
		expect(takeAfterVault()).toBeNull();
	});

	it('does without storage', () => {
		vi.stubGlobal('sessionStorage', undefined);
		expect(() => keepForAfterVault('/home')).not.toThrow();
		expect(takeAfterVault()).toBeNull();
	});
});
