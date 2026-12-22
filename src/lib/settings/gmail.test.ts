import { describe, expect, it } from 'vitest';
import type { RequestOptions } from '#lib/api/client.js';
import {
	disconnectGmail,
	gmailConnectErrorMessage,
	gmailDisconnectNote,
	gmailReturnTo,
	gmailStatusLine,
	readGmailReturn,
	startGmailConnect,
	type GmailApi
} from './gmail';
import { readCalendarReturn, withoutCalendarReturn } from './google-calendar';

class FakeApi implements GmailApi {
	calls: { path: string; options?: RequestOptions }[] = [];
	async request<T>(path: string, options?: RequestOptions): Promise<T> {
		this.calls.push({ path, options });
		return { authorizeURL: 'https://accounts.google.com/o/oauth2/auth?x=1' } as T;
	}
}

function httpError(statusCode: number) {
	return { kind: 'httpError', statusCode, data: new Uint8Array() };
}

describe('gmail connect', () => {
	it('comes back to this page, tagged as a Gmail return', async () => {
		const back = gmailReturnTo(
			new URL('https://app.luminavault.fyi/settings/connections?status=error&reason=x')
		);
		expect(back).toBe('https://app.luminavault.fyi/settings/connections?google=gmail');

		const api = new FakeApi();
		expect(await startGmailConnect(api, back)).toContain('accounts.google.com');
		expect(api.calls[0]).toEqual({
			path: `/v1/mail/gmail/connect?returnTo=${encodeURIComponent(back)}`,
			options: { method: 'POST' }
		});

		await disconnectGmail(api);
		expect(api.calls[1]).toEqual({
			path: '/v1/mail/gmail/disconnect',
			options: { method: 'POST' }
		});
	});

	it('explains a connect the server refused', () => {
		expect(gmailConnectErrorMessage(httpError(503))).toBe(
			'Gmail is not available on this server yet.'
		);
		expect(gmailConnectErrorMessage(httpError(400))).toBe(
			'This address cannot receive the Google sign-in.'
		);
		expect(gmailConnectErrorMessage(new Error('offline'))).toBe('offline');
	});
});

describe('the return from Google', () => {
	it('reads a Gmail return and leaves it alone for Calendar', () => {
		const ok = new URL('https://x.test/settings/connections?google=gmail&status=ok');
		expect(readGmailReturn(ok)).toEqual({ ok: true });
		expect(readCalendarReturn(ok)).toBeNull();

		const declined = new URL(
			'https://x.test/settings/connections?google=gmail&status=error&reason=access_denied'
		);
		expect(readGmailReturn(declined)).toEqual({
			ok: false,
			message: 'You declined access in Google, so Gmail was not connected.'
		});
		expect(
			readGmailReturn(new URL('https://x.test/s?google=gmail&status=error&reason=odd'))
		).toEqual({ ok: false, message: 'Gmail could not be connected.' });
		expect(
			readGmailReturn(new URL('https://x.test/s?google=gmail&status=error&reason=account_mismatch'))
		).toEqual({
			ok: false,
			message:
				'Lumina uses one Google account, and Google Drive backup is using a different one. Choose the same account, or disconnect Google Drive in Settings, Account first.'
		});
	});

	it('ignores a Calendar return and an ordinary load', () => {
		expect(readGmailReturn(new URL('https://x.test/s?status=ok'))).toBeNull();
		expect(readCalendarReturn(new URL('https://x.test/s?status=ok'))).toEqual({ ok: true });
		expect(readGmailReturn(new URL('https://x.test/s?google=gmail'))).toBeNull();
		expect(readGmailReturn(new URL('https://x.test/s?google=drive&status=ok'))).toBeNull();
	});

	it('strips the tag with the result', () => {
		expect(
			withoutCalendarReturn(new URL('https://x.test/settings/connections?google=gmail&status=ok'))
		).toBe('/settings/connections');
	});
});

describe('row copy', () => {
	const base = { connected: false, needsReauth: false, calendarConnected: false };

	it('says who is connected, or what to do', () => {
		expect(gmailStatusLine({ ...base, connected: true, accountEmail: 'ada@example.com' })).toBe(
			'Connected as ada@example.com'
		);
		expect(gmailStatusLine({ ...base, connected: true, accountEmail: null })).toBe('Connected');
		expect(gmailStatusLine({ ...base, needsReauth: true })).toMatch(/reconnect/);
		expect(gmailStatusLine(base)).toBe('Not connected.');
	});

	it('says what Disconnect does to Calendar', () => {
		expect(gmailDisconnectNote(base)).toBeNull();
		expect(gmailDisconnectNote({ ...base, connected: true, calendarConnected: true })).toBe(
			'Disconnecting keeps Google Calendar connected.'
		);
		expect(gmailDisconnectNote({ ...base, connected: true })).toMatch(/revokes/);
	});
});
