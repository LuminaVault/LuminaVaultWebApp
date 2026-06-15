import { goto } from '$app/navigation';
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

/** Navigate after sign-in — honors ?redirect= when vault is ready. */
export async function redirectAfterAuth(redirectTo?: string | null): Promise<void> {
	const fallback = postAuthPath(session.vaultInitialized);
	const path =
		redirectTo?.startsWith('/') && session.vaultInitialized ? redirectTo : fallback;
	await goto(path);
}
