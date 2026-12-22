/**
 * Gmail on the web — `/v1/mail/gmail/{status,connect,disconnect}`.
 *
 * Gmail is an incremental `gmail.readonly` scope on the same Google grant as
 * Calendar, so connecting one keeps the other and disconnecting one leaves
 * the other working. The connect flow is Calendar's: a full-page redirect to
 * Google, back through the server callback, landing on `returnTo` with
 * `status=ok` or `status=error&reason=…`. Our `returnTo` carries
 * `google=gmail` so the page knows which connect came back.
 */

import type { RequestOptions } from '#lib/api/client.js';
import { isAPIError } from '#lib/api/errors.js';
import { friendlyLoadError } from '#lib/dashboard/format.js';
import type { components } from '#lib/types/generated/api.js';
import {
	DRIVE_ACCOUNT_MISMATCH,
	GOOGLE_RETURN_TAG,
	withoutCalendarReturn
} from '#lib/settings/google-calendar.js';

export type GmailStatus = components['schemas']['GmailStatusResponse'];
type ConnectStart = components['schemas']['CalendarConnectStartResponse'];

export interface GmailApi {
	request<T>(path: string, options?: RequestOptions): Promise<T>;
}

/** Shown beside the row: what Lumina reads, and what it never does. */
export const GMAIL_PRIVACY_LINE =
	'Lumina reads sender, subject and a snippet; never message bodies. Nothing from your inbox is stored.';

export function getGmailStatus(api: GmailApi): Promise<GmailStatus> {
	return api.request<GmailStatus>('/v1/mail/gmail/status');
}

/** `pageURL` minus any earlier result, tagged as a Gmail return. */
// Both take the readonly shape `page.url` has in SvelteKit 3; neither mutates it.
export function gmailReturnTo(pageURL: { readonly href: string; readonly origin: string }): string {
	const back = new URL(withoutCalendarReturn(pageURL), pageURL.origin);
	back.searchParams.set(GOOGLE_RETURN_TAG, 'gmail');
	return back.href;
}

/** Google's consent URL, set to come back to `returnTo`. */
export async function startGmailConnect(api: GmailApi, returnTo: string): Promise<string> {
	const response = await api.request<ConnectStart>(
		`/v1/mail/gmail/connect?returnTo=${encodeURIComponent(returnTo)}`,
		{ method: 'POST' }
	);
	return response.authorizeURL;
}

export function disconnectGmail(api: GmailApi): Promise<void> {
	return api.request<void>('/v1/mail/gmail/disconnect', { method: 'POST' });
}

/** Copy for a failed connect start: 503 means this server has no Google
 *  sign-in set up, 400 that this address may not receive the callback. */
export function gmailConnectErrorMessage(err: unknown): string {
	if (isAPIError(err) && err.kind === 'httpError') {
		if (err.statusCode === 503) return 'Gmail is not available on this server yet.';
		if (err.statusCode === 400) return 'This address cannot receive the Google sign-in.';
	}
	return friendlyLoadError(err, 'Could not start the Google sign-in.');
}

export type GmailReturn = { ok: true } | { ok: false; message: string } | null;

/** The result of a Gmail connect, or `null` when this load is not one. */
export function readGmailReturn(url: {
	readonly searchParams: Pick<URLSearchParams, 'get'>;
}): GmailReturn {
	if (url.searchParams.get(GOOGLE_RETURN_TAG) !== 'gmail') return null;
	const status = url.searchParams.get('status');
	if (status === 'ok') return { ok: true };
	if (status !== 'error') return null;
	const reason = url.searchParams.get('reason') ?? '';
	const copy: Record<string, string> = {
		access_denied: 'You declined access in Google, so Gmail was not connected.',
		session_not_found: 'That connect attempt expired. Try again.',
		exchange_failed: 'Google did not accept the sign-in. Try again.',
		missing_code: 'Google did not finish the sign-in. Try again.',
		account_mismatch: DRIVE_ACCOUNT_MISMATCH
	};
	return { ok: false, message: copy[reason] ?? 'Gmail could not be connected.' };
}

/** One line for the row's state. */
export function gmailStatusLine(status: GmailStatus): string {
	if (status.connected) {
		return `Connected${status.accountEmail ? ` as ${status.accountEmail}` : ''}`;
	}
	if (status.needsReauth) return 'Access expired — reconnect to keep reading your inbox.';
	return 'Not connected.';
}

/** What Disconnect will do, which depends on whether Calendar shares the grant. */
export function gmailDisconnectNote(status: GmailStatus): string | null {
	if (!status.connected) return null;
	return status.calendarConnected
		? 'Disconnecting keeps Google Calendar connected.'
		: 'Disconnecting revokes Lumina’s Google access.';
}
