/**
 * The apex, `luminavault.fyi`, is bound to the same Worker as the app — but
 * only because it has to be. It is the WebAuthn relying-party ID, and Apple
 * fetches its verification files from that exact origin, so something must
 * answer there. It is not a second front door to the app.
 *
 * A browser on `app.luminavault.fyi` may present an RP ID of its own host or
 * of the apex, never of the sibling `api.luminavault.fyi` — which is why the
 * apex has to exist at all for passkeys to work on web.
 */
export const APEX_HOST = 'luminavault.fyi';
export const CANONICAL_ORIGIN = 'https://app.luminavault.fyi';

/**
 * `/.well-known/*` must be answered at the apex, never redirected: Apple does
 * not follow redirects when fetching either the app-site-association file or
 * the Sign in with Apple domain-verification file, and a 302 fails
 * verification with no error surfaced anywhere.
 *
 * In practice these paths are static assets and the ASSETS binding answers
 * before the worker runs, so this branch is a second line of defence in case
 * that ordering ever changes.
 */
const NEVER_REDIRECT = '/.well-known/';

/**
 * Whether a request arrived on the apex.
 *
 * Callers must test this *before* touching `url.search`: SvelteKit forbids
 * reading it while prerendering, and the prerenderer runs every hook. The
 * prerender host is never the apex, so this returns false and the caller
 * returns early without ever constructing the query string.
 */

/**
 * Where an apex request should be sent, or `null` to handle it here.
 *
 * `host` is the request's Host header. Cloudflare routes on it, and it is the
 * only thing that distinguishes an apex request from an app one — the worker
 * and its bundle are identical for both.
 */
export function isApexHost(host: string | null): boolean {
	if (!host) return false;
	// Strip a port so `luminavault.fyi:8789` still matches in local dev.
	const hostname = host.split(':')[0].toLowerCase();
	return hostname === APEX_HOST || hostname === `www.${APEX_HOST}`;
}

export function canonicalRedirect(host: string | null, pathAndQuery: string): string | null {
	if (!isApexHost(host)) return null;

	const path = pathAndQuery.startsWith('/') ? pathAndQuery : `/${pathAndQuery}`;
	if (path.startsWith(NEVER_REDIRECT)) return null;

	return new URL(path, CANONICAL_ORIGIN).toString();
}
