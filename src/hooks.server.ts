import { sequence } from '@sveltejs/kit/hooks';
import type { Handle } from '@sveltejs/kit';
import { PUBLIC_API_BASE_URL } from '$env/static/public';
import { env } from '$env/dynamic/public';
import { normalizeHost } from '$lib/telemetry/posthog';
import { getTextDirection } from '$lib/paraglide/runtime';
import { paraglideMiddleware } from '$lib/paraglide/server';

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
	return normalizeHost(env.PUBLIC_POSTHOG_HOST);
}

const handleSecurityHeaders: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);
	const api = apiOrigin();
	const connect = ["'self'", api, analyticsOrigin()].filter(Boolean).join(' ');
	// SvelteKit injects inline hydration scripts without a nonce (no svelte.config
	// CSP config in this repo), so script-src permits 'unsafe-inline'. Stored/reflected
	// script is already neutralised by DOMPurify; CSP's high-value contributions here
	// are connect-src (exfil) and frame-ancestors (clickjacking). Restore nonce-based
	// script-src via kit.csp once svelte.config.js is reinstated.
	const csp = [
		"default-src 'self'",
		"script-src 'self' 'unsafe-inline'",
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' data: https:",
		"font-src 'self' data:",
		`connect-src ${connect}`,
		"object-src 'none'",
		"base-uri 'self'",
		"form-action 'self'",
		"frame-ancestors 'none'"
	].join('; ');

	response.headers.set('Content-Security-Policy', csp);
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('X-Frame-Options', 'DENY');
	response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
	response.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
	response.headers.set('Permissions-Policy', 'geolocation=(), camera=(), microphone=()');
	response.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
	return response;
};

const handleParaglide: Handle = ({ event, resolve }) =>
	paraglideMiddleware(event.request, ({ request, locale }) => {
		event.request = request;

		return resolve(event, {
			transformPageChunk: ({ html }) =>
				html
					.replace('%paraglide.lang%', locale)
					.replace('%paraglide.dir%', getTextDirection(locale))
		});
	});

export const handle: Handle = sequence(handleSecurityHeaders, handleParaglide);
