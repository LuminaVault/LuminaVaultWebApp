/**
 * Where someone was going when they were asked to sign in.
 *
 * It travels as `?redirect=` between the sign-in pages. A new account goes
 * through the welcome steps and vault creation first, which carry no query, so
 * there it waits in this tab's session storage.
 */

const KEY = 'lv_after_vault';

/**
 * A path on this site. A leading `/` is not enough: browsers read
 * `//example.com`, `/\example.com` and `/<tab>/example.com` as another site. So
 * the same parser decides.
 */
export function isInternalPath(path: string | null | undefined): path is string {
	if (!path?.startsWith('/')) return false;
	const here = 'https://here.invalid';
	try {
		return new URL(path, here).origin === here;
	} catch {
		return false;
	}
}

/** `?redirect=…` for the next sign-in page, or nothing when there is none to carry. */
export function redirectQuery(redirectTo: string | null): '' | `?redirect=${string}` {
	return isInternalPath(redirectTo) ? `?redirect=${encodeURIComponent(redirectTo)}` : '';
}

/** Remembers `path` until the vault exists. `null` forgets an older one. */
export function keepForAfterVault(path: string | null): void {
	try {
		if (path === null) sessionStorage.removeItem(KEY);
		else sessionStorage.setItem(KEY, path);
	} catch {
		// No storage (a locked-down profile): the new account lands on home.
	}
}

/** The remembered path, once. */
export function takeAfterVault(): string | null {
	try {
		const path = sessionStorage.getItem(KEY);
		sessionStorage.removeItem(KEY);
		return isInternalPath(path) ? path : null;
	} catch {
		return null;
	}
}
