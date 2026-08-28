import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import type { PathnameWithSearchOrHash } from '$app/types';
import { session } from '$lib/stores/session.svelte';
import { postAuthPath } from '$lib/types/auth';

let bootstrapPromise: Promise<void> | null = null;

/** Restore refresh token once per tab load before route guards run. */
export function ensureSessionBootstrapped(): Promise<void> {
	if (!bootstrapPromise) {
		bootstrapPromise = session.bootstrap();
	}
	return bootstrapPromise;
}

/**
 * Navigate after sign-in — honors ?redirect= when the vault is ready.
 *
 * `redirectTo` is read straight out of the query string, so it is untrusted. A
 * leading `/` is not enough to prove it is internal: `//example.com` is a
 * protocol-relative URL that resolves to another origin, so it is rejected too.
 */
export async function redirectAfterAuth(redirectTo?: string | null): Promise<void> {
	const fallback = postAuthPath(session.vaultInitialized);
	const isInternal = Boolean(
		redirectTo && redirectTo.startsWith('/') && !redirectTo.startsWith('//')
	);
	// The cast is what the check above earns: an internal absolute path, which
	// may carry the search and hash the user was last on.
	const path =
		isInternal && session.vaultInitialized ? (redirectTo as PathnameWithSearchOrHash) : fallback;
	await goto(resolve(path));
}
