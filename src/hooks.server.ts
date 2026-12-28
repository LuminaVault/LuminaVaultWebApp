import { sequence, type Handle } from '@sveltejs/kit/hooks';

import {
	PUBLIC_API_BASE_URL,
	PUBLIC_POSTHOG_HOST,
	PUBLIC_GOOGLE_CLIENT_ID,
	PUBLIC_APPLE_SERVICES_ID
} from '$app/env/public';

import { normalizeHost } from '#lib/telemetry/posthog.js';
import { getTextDirection } from '#lib/paraglide/runtime.js';
import { paraglideMiddleware } from '#lib/paraglide/server.js';

// Audit W5 — the `better-auth` scaffold (cookie sessions + SQLite via drizzle) was wired
// here but the app authenticates entirely against the LuminaVault API with bearer tokens;
// nothing read `locals.session`/`locals.user`. Removed to drop a dormant dual-auth surface
// (it ran a DB `getSession()` on every request) and its weak `BETTER_AUTH_SECRET`.

// Origin the bearer token legitimately talks to (REST + SSE). CSP `connect-src` is
// locked to self + this host so an injected script cannot exfiltrate the token to a
// third-party host — this is the browser-enforced backstop to the DOMPurify sanitizer
// and the api-base-url allowlist. NOTE: BYO-server-on-web would need its host added
// here; that trade-off is intentional (it also hardens the token-exfil surface).
function apiOrigin(): string {
	try {
		return new URL(PUBLIC_API_BASE_URL).origin;
	} catch {
		return '';
	}
}

// PostHog ingestion (`src/lib/telemetry/posthog.ts`). The SDK is bundled and
// dynamically imported, so only connect-src needs this host — script-src is
// untouched. Present even when the key is empty: the host is public and it
// keeps the header identical between environments.
function analyticsOrigin(): string {
	return normalizeHost(PUBLIC_POSTHOG_HOST);
}

// Third-party sign-in SDKs, and only when a provider is actually configured
// (`src/lib/auth/oauth-providers.ts` hides a button without its client id).
// Keeping these out of the header on a deployment with no OAuth configured
// means the allowance exists only where it is used.
//
// Google serves its SDK from accounts.google.com and talks back to the same
// host; Apple serves appleid.cdn-apple.com and talks to appleid.apple.com. Both
// sign in through a popup, so both need frame-src as well — a missing frame-src
// renders the Google button as a blank box with nothing in the console.
function oauthHosts(): { script: string[]; connect: string[]; frame: string[] } {
	const google = PUBLIC_GOOGLE_CLIENT_ID?.trim();
	const apple = PUBLIC_APPLE_SERVICES_ID?.trim();
	const script: string[] = [];
	const connect: string[] = [];
	const frame: string[] = [];
	if (google) {
		script.push('https://accounts.google.com');
		connect.push('https://accounts.google.com');
		frame.push('https://accounts.google.com');
	}
	if (apple) {
		script.push('https://appleid.cdn-apple.com');
		connect.push('https://appleid.apple.com');
		frame.push('https://appleid.apple.com');
	}
	return { script, connect, frame };
}

const handleSecurityHeaders: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);
	const api = apiOrigin();
	const oauth = oauthHosts();
	const connect = ["'self'", api, analyticsOrigin(), ...oauth.connect].filter(Boolean).join(' ');
	// SvelteKit injects inline hydration scripts without a nonce (no svelte.config
	// CSP config in this repo), so script-src permits 'unsafe-inline'. Stored/reflected
	// script is already neutralised by DOMPurify; CSP's high-value contributions here
	// are connect-src (exfil) and frame-ancestors (clickjacking). Restore nonce-based
	// script-src via kit.csp once svelte.config.js is reinstated.
	const csp = [
		"default-src 'self'",
		["script-src 'self' 'unsafe-inline'", ...oauth.script].join(' '),
		"style-src 'self' 'unsafe-inline'",
		// blob: is for images stored in the vault. They need the bearer token, so
		// they are fetched and shown from memory (`#lib/vault/note-images.ts`).
		"img-src 'self' data: blob: https:",
		"font-src 'self' data:",
		`connect-src ${connect}`,
		// The vault's PDFs and recordings are shown from memory too.
		['frame-src blob:', ...oauth.frame].join(' '),
		"media-src 'self' blob:",
		"object-src 'none'",
		"base-uri 'self'",
		"form-action 'self'",
		"frame-ancestors 'none'"
	].join('; ');

	response.headers.set('Content-Security-Policy', csp);
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('X-Frame-Options', 'DENY');
	response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
	// `same-origin` severs the opener relationship outright, which breaks both
	// sign-in popups: Google reads `window.closed` on the popup it opened and
	// Apple posts its result back through the opener. `same-origin-allow-popups`
	// keeps this document isolated from any window that opened *it* — the
	// direction that matters for cross-origin attacks — while letting popups we
	// open ourselves report back. Only relaxed where a provider is configured.
	const allowsPopups = oauth.script.length > 0;
	response.headers.set(
		'Cross-Origin-Opener-Policy',
		allowsPopups ? 'same-origin-allow-popups' : 'same-origin'
	);
	response.headers.set('Permissions-Policy', 'geolocation=(), camera=(), microphone=(self)');
	response.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
	return response;
};

const handleParaglide: Handle = ({ event, resolve }) =>
	// `event.request` is readonly in SvelteKit 3. Nothing is lost by not
	// swapping in paraglide's request: the strategy has no `url` step, so it is a
	// same-URL clone, and `reroute` in hooks.ts already de-localizes paths.
	paraglideMiddleware(event.request, ({ locale }) => {
		return resolve(event, {
			transformPageChunk: ({ html }) =>
				html
					.replace('%paraglide.lang%', locale)
					.replace('%paraglide.dir%', getTextDirection(locale))
		});
	});

export const handle: Handle = sequence(handleSecurityHeaders, handleParaglide);
