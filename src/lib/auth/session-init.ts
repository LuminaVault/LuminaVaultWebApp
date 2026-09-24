import { goto } from '$app/navigation';
import type { PathnameWithSearchOrHash } from '$app/types';
import { resolveRoute } from '#lib/navigation/resolve-route.js';
import { session } from '#lib/stores/session.svelte.js';
import { hasCompletedFunnel } from '#lib/onboarding/funnel.js';
import { postAuthPath } from '#lib/types/auth.js';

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
	const fallback = postAuthPath(session.vaultInitialized, hasCompletedFunnel());
	const isInternal = Boolean(
		redirectTo && redirectTo.startsWith('/') && !redirectTo.startsWith('//')
	);
	// The cast is what the check above earns: an internal absolute path, which
	// may carry the search and hash the user was last on. `Path`s have no
	// leading slash (SvelteKit 3), so it is dropped here.
	const path =
		isInternal && session.vaultInitialized
			? (redirectTo!.slice(1) as PathnameWithSearchOrHash)
			: fallback;
	// `resolveRoute` resolves, but the rule cannot see that here: it only accepts
	// a literal `resolve()` call or an expression it can type-check, and
	// `eslint.config.js` enables the TypeScript project service for `.svelte`
	// files only — so in a plain `.ts` module the return type is invisible to it.
	// eslint-disable-next-line svelte/no-navigation-without-resolve
	await goto(resolveRoute(path));
}
