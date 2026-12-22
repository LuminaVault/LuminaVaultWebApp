/**
 * Google Calendar on the web — `/v1/calendar/{status,connect,disconnect}`.
 *
 * Connect is a full-page redirect: the server hands back Google's consent
 * URL, Google returns to the server callback, and the server sends the
 * browser back to `returnTo` with `status=ok` or `status=error&reason=…`.
 * `returnTo` must be on the server's allowed web origins.
 */

import type { RequestOptions } from '#lib/api/client.js';
import type { components } from '#lib/types/generated/api.js';

export type CalendarStatus = components['schemas']['CalendarStatusResponse'];
export type CalendarConnectStart = components['schemas']['CalendarConnectStartResponse'];

export interface CalendarApi {
	request<T>(path: string, options?: RequestOptions): Promise<T>;
}

export function getCalendarStatus(api: CalendarApi): Promise<CalendarStatus> {
	return api.request<CalendarStatus>('/v1/calendar/status');
}

/** Google's consent URL, set to come back to `returnTo`. */
export async function startCalendarConnect(api: CalendarApi, returnTo: string): Promise<string> {
	const response = await api.request<CalendarConnectStart>(
		`/v1/calendar/connect?returnTo=${encodeURIComponent(returnTo)}`,
		{ method: 'POST' }
	);
	return response.authorizeURL;
}

export function disconnectCalendar(api: CalendarApi): Promise<void> {
	return api.request<void>('/v1/calendar/disconnect', { method: 'POST' });
}

/**
 * Query parameter marking which Google connect a return belongs to. Calendar,
 * Gmail and Drive share one callback, and the first two both land back on
 * Settings → Connections, so `returnTo` is tagged to tell their `status=ok`s
 * apart. The server keeps any query `returnTo` already has.
 */
export const GOOGLE_RETURN_TAG = 'google';

/** Calendar and Gmail cannot move to another account while Drive uses this one. */
export const DRIVE_ACCOUNT_MISMATCH =
	'Lumina uses one Google account, and Google Drive backup is using a different one. Choose the same account, or disconnect Google Drive in Settings, Account first.';

export type CalendarReturn = { ok: true } | { ok: false; message: string } | null;

/**
 * Reads the result the server appended when Google sent the browser back.
 * `null` when this page load is not a return from Google.
 */
// Both take the readonly shape `page.url` has in SvelteKit 3; neither mutates it.
export function readCalendarReturn(url: {
	readonly searchParams: Pick<URLSearchParams, 'get'>;
}): CalendarReturn {
	// Gmail and Drive ride the same Google callback; their returns are tagged
	// and read by `readGmailReturn` and `readDriveReturn` instead.
	const tag = url.searchParams.get(GOOGLE_RETURN_TAG);
	if (tag === 'gmail' || tag === 'drive') return null;
	const status = url.searchParams.get('status');
	if (status === 'ok') return { ok: true };
	if (status !== 'error') return null;
	const reason = url.searchParams.get('reason') ?? '';
	const copy: Record<string, string> = {
		access_denied: 'You declined access in Google, so nothing was connected.',
		session_not_found: 'That connect attempt expired. Try again.',
		exchange_failed: 'Google did not accept the sign-in. Try again.',
		missing_code: 'Google did not finish the sign-in. Try again.',
		account_mismatch: DRIVE_ACCOUNT_MISMATCH
	};
	return { ok: false, message: copy[reason] ?? 'Google Calendar could not be connected.' };
}

/** `url` without the `status`/`reason` the callback added. */
export function withoutCalendarReturn(url: { readonly href: string }): string {
	const clean = new URL(url.href);
	clean.searchParams.delete('status');
	clean.searchParams.delete('reason');
	clean.searchParams.delete(GOOGLE_RETURN_TAG);
	return clean.pathname + (clean.search || '') + clean.hash;
}
