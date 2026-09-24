/**
 * `PUT /v1/me/hermes/cron/config` — the front door for a BYO Hermes.
 *
 * This is the only route that accepts the user's **dashboard** URL and its
 * static bearer. Everything else in the mirror (skills writes, cron, vault,
 * sessions) is unreachable until this pair is stored, which is why the form
 * that calls it sits beside the mirror card rather than behind it.
 *
 * Two things shape this module:
 *
 *  1. **The token is write-only.** The server seals it with `SecretBox` and no
 *     read endpoint ever returns it. Nothing here holds it beyond the single
 *     request, echoes it back, or hands it to telemetry.
 *  2. **A 200 is the probe, not just an ack.** The handler stores the pair and
 *     then immediately lists cron jobs through the dashboard, so the response
 *     tells us whether the bearer was actually honoured. The dashboard honours
 *     a static bearer only when bound to loopback behind the operator's own TLS
 *     proxy; a non-loopback bind falls back to an OAuth gate with no bearer
 *     path and answers `hermes_dashboard_auth_mode_unsupported`. That single
 *     failure is the one a real user hits, so it gets the fix, not the code.
 */

import type { RequestOptions } from '#lib/api/client.js';
import { HERMES_DASHBOARD_FIX_HINT, type HermesDashboardAuthMode } from '#lib/api/hermes-mirror.js';
import { readHttpErrorMessage } from '#lib/settings/errors.js';
import { HERMES_API_SERVER_PORT, isTailnetHost } from '#lib/settings/hermes-endpoint.js';
import type { components } from '#lib/types/generated/api.js';

export type HermesCronListResponse = components['schemas']['HermesCronListResponse'];
export type HermesCronJob = components['schemas']['HermesCronJob'];

/** The slice of `ApiClient` this module needs; tests pass a fake. */
export interface HermesDashboardApi {
	request<T>(path: string, options?: RequestOptions): Promise<T>;
}

export const hermesDashboardPaths = {
	config: () => '/v1/me/hermes/cron/config'
} as const;

/**
 * Stores the dashboard URL + token and returns the jobs the server could list
 * through them. Rejects with the server's stable code on a failed probe.
 */
export function linkHermesDashboard(
	api: HermesDashboardApi,
	dashboardUrl: string,
	dashboardToken: string
): Promise<HermesCronListResponse> {
	return api.request<HermesCronListResponse>(hermesDashboardPaths.config(), {
		method: 'PUT',
		bodyEncoding: 'json',
		body: { dashboardUrl: dashboardUrl.trim(), dashboardToken }
	});
}

/* --------------------------------------------------------- validation --- */

export type HermesDashboardUrlCheck =
	| { ok: true; url: string }
	| { ok: false; reason: 'empty' | 'unparseable' | 'scheme' | 'host'; message: string };

/**
 * Client-side gate on the URL field, so obvious junk never becomes a request.
 *
 * The server's `SSRFGuard` is the authority and rejects far more than this —
 * but it does so from `PUT /v1/me/hermes/cron/config` as an *untyped 500*
 * (the guard's rejection is never mapped to a 4xx there), which reads to a user
 * as "LuminaVault broke". Catching the three mistakes that are decidable in the
 * browser keeps that 500 for the cases that genuinely need a DNS lookup.
 */
export function checkDashboardUrl(raw: string): HermesDashboardUrlCheck {
	const trimmed = raw.trim();
	if (!trimmed) {
		return { ok: false, reason: 'empty', message: 'Enter the URL of your Hermes dashboard.' };
	}

	let url: URL;
	try {
		url = new URL(trimmed);
	} catch {
		return {
			ok: false,
			reason: 'unparseable',
			message: 'That is not a URL. Include the scheme, for example https://hermes.yourdomain.com.'
		};
	}

	if (url.protocol !== 'http:' && url.protocol !== 'https:') {
		return {
			ok: false,
			reason: 'scheme',
			message: `${url.protocol.replace(':', '')} is not supported. The dashboard URL must start with https:// (or http:// on a tailnet).`
		};
	}

	if (!url.hostname) {
		return {
			ok: false,
			reason: 'host',
			message:
				'That URL has no hostname. Include the host, for example https://hermes.yourdomain.com.'
		};
	}

	return { ok: true, url: trimmed };
}

export interface HermesDashboardUrlWarning {
	kind: 'api-server-port' | 'tailnet' | 'insecure-scheme';
	message: string;
}

/**
 * Advisory notes while the URL is typed. Deliberately *not*
 * `inspectHermesBaseURL` from `hermes-endpoint.ts`: that one warns about port
 * 9119 because it guards the `api_server` field, and 9119 is exactly right
 * here. The mistake worth catching in this field is the mirror image — pasting
 * the `api_server` port into the dashboard box.
 */
export function inspectDashboardUrl(raw: string): HermesDashboardUrlWarning[] {
	const trimmed = raw.trim();
	if (!trimmed) return [];

	let url: URL;
	try {
		url = new URL(trimmed);
	} catch {
		return [];
	}
	if (url.protocol !== 'http:' && url.protocol !== 'https:') return [];

	const warnings: HermesDashboardUrlWarning[] = [];

	if (url.port === String(HERMES_API_SERVER_PORT)) {
		warnings.push({
			kind: 'api-server-port',
			message: `Port ${HERMES_API_SERVER_PORT} is the Hermes API server, which you already linked above. The dashboard is a different service — usually port 9119, or whatever your reverse proxy puts in front of it.`
		});
	}

	if (isTailnetHost(url.hostname)) {
		warnings.push({
			kind: 'tailnet',
			message:
				'That is a tailnet address. It only works when this web app is signed into a LuminaVault server on the same tailnet — the managed cloud API cannot join it.'
		});
	} else if (url.protocol === 'http:') {
		warnings.push({
			kind: 'insecure-scheme',
			message:
				'Plain http sends the dashboard token unencrypted. Put the dashboard behind https — which is the same reverse proxy the loopback bind needs anyway.'
		});
	}

	return warnings;
}

/* ------------------------------------------------------------ outcome --- */

/**
 * What the save actually proved about the dashboard.
 *
 * `authMode` mirrors `HermesDashboardAuthMode` on the server: the probe that
 * ran inside the save lands on exactly one of those four states, and `upstream`
 * covers the codes that say nothing about auth (a 500 from Hermes itself, an
 * unreadable body). Each carries copy the user can act on — a bare code is
 * never the whole message.
 */
export type HermesDashboardLinkMode = HermesDashboardAuthMode | 'upstream';

export interface HermesDashboardLinkOutcome {
	tone: 'success' | 'error';
	mode: HermesDashboardLinkMode;
	title: string;
	hint: string;
	/** The server's stable code, kept verbatim so the user can quote it. */
	code: string | null;
}

/** A 200: the dashboard honoured the bearer and listed jobs. */
export function describeDashboardLinkSuccess(
	response: HermesCronListResponse
): HermesDashboardLinkOutcome {
	const jobs = response.jobs?.length ?? 0;
	const managed = response.source === 'managed';
	return {
		tone: 'success',
		mode: 'bearer',
		title: 'Dashboard linked.',
		hint: managed
			? `Saved. Cron still comes from your managed Hermes container, which takes precedence — ${countJobs(jobs)} scheduled.`
			: `Your Hermes accepted the token and answered with ${countJobs(jobs)}. Skills writes, cron and vault actions are now available.`,
		code: null
	};
}

const UPSTREAM_STATUS = /^byo_cron_http_(\d{3})$/;

/** Anything else: turn the stable code into the fix for that exact state. */
export function describeDashboardLinkFailure(error: unknown): HermesDashboardLinkOutcome {
	const code = readHttpErrorMessage(error)?.trim() || null;

	if (code === 'hermes_dashboard_auth_mode_unsupported') {
		return {
			tone: 'error',
			mode: 'oauth_only',
			title: 'Saved, but your dashboard is behind its sign-in page.',
			hint: `Hermes only offers the OAuth gate — there is no bearer path — when the dashboard listens on anything other than loopback. ${HERMES_DASHBOARD_FIX_HINT}`,
			code
		};
	}

	if (code === 'byo_cron_http_401' || code === 'hermes_dashboard_unauthorized') {
		return {
			tone: 'error',
			mode: 'unauthorized',
			title: 'Saved, but Hermes rejected the token.',
			hint: 'The dashboard is reachable and does accept bearer tokens — this one is not the right value. Copy the dashboard token from your Hermes configuration and save again.',
			code
		};
	}

	if (code === 'hermes_dashboard_unreachable') {
		return {
			tone: 'error',
			mode: 'unreachable',
			title: 'Saved, but your dashboard did not answer.',
			hint: `Check that Hermes is running and that the LuminaVault server can reach that URL from where it runs — a loopback or tailnet address is only reachable from a LuminaVault on the same host or tailnet. ${HERMES_DASHBOARD_FIX_HINT}`,
			code
		};
	}

	const upstream = code ? UPSTREAM_STATUS.exec(code) : null;
	if (upstream) {
		return {
			tone: 'error',
			mode: 'upstream',
			title: `Saved, but your dashboard answered ${upstream[1]}.`,
			hint: 'The credentials are stored. Check the Hermes logs for that request, then use Test connection again.',
			code
		};
	}

	// Everything else stays verbatim: an unmapped server code is more useful to
	// the user (and to a bug report) than a sentence that invents a cause.
	if (code) {
		return {
			tone: 'error',
			mode: 'upstream',
			title: 'Hermes could not be linked.',
			hint: `The server said: ${code}`,
			code
		};
	}

	return {
		tone: 'error',
		mode: 'upstream',
		title: 'Hermes could not be linked.',
		hint:
			error instanceof Error && error.message
				? error.message
				: 'The request did not reach LuminaVault. Check your connection and try again.',
		code: null
	};
}

function countJobs(count: number): string {
	return `${count} scheduled job${count === 1 ? '' : 's'}`;
}
