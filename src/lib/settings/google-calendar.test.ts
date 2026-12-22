import { describe, expect, it } from 'vitest';
import type { RequestOptions } from '#lib/api/client.js';
import {
	disconnectCalendar,
	readCalendarReturn,
	startCalendarConnect,
	withoutCalendarReturn,
	type CalendarApi
} from './google-calendar';

class FakeApi implements CalendarApi {
	calls: { path: string; options?: RequestOptions }[] = [];
	async request<T>(path: string, options?: RequestOptions): Promise<T> {
		this.calls.push({ path, options });
		return { authorizeURL: 'https://accounts.google.com/o/oauth2/auth?x=1' } as T;
	}
}

describe('google calendar connect', () => {
	it('asks the server to come back to this page', async () => {
		const api = new FakeApi();
		const url = await startCalendarConnect(api, 'https://app.luminavault.fyi/settings/connections');
		expect(url).toContain('accounts.google.com');
		expect(api.calls[0]).toEqual({
			path: '/v1/calendar/connect?returnTo=https%3A%2F%2Fapp.luminavault.fyi%2Fsettings%2Fconnections',
			options: { method: 'POST' }
		});
		await disconnectCalendar(api);
		expect(api.calls[1].path).toBe('/v1/calendar/disconnect');
	});

	it('reads the result Google came back with', () => {
		expect(readCalendarReturn(new URL('https://x.test/s?status=ok'))).toEqual({ ok: true });
		expect(
			readCalendarReturn(new URL('https://x.test/s?status=error&reason=access_denied'))
		).toEqual({
			ok: false,
			message: 'You declined access in Google, so nothing was connected.'
		});
		expect(readCalendarReturn(new URL('https://x.test/s?status=error&reason=weird'))).toMatchObject(
			{
				ok: false
			}
		);
		expect(readCalendarReturn(new URL('https://x.test/s'))).toBeNull();
		expect(readCalendarReturn(new URL('https://x.test/s?status=pending'))).toBeNull();
	});

	it('leaves a Google Drive return alone', () => {
		expect(readCalendarReturn(new URL('https://x.test/s?google=drive&status=ok'))).toBeNull();
		expect(
			readCalendarReturn(new URL('https://x.test/s?google=drive&status=error&reason=weird'))
		).toBeNull();
	});

	it('explains a different Google account than the Drive backup uses', () => {
		expect(
			readCalendarReturn(new URL('https://x.test/s?status=error&reason=account_mismatch'))
		).toEqual({
			ok: false,
			message:
				'Lumina uses one Google account, and Google Drive backup is using a different one. Choose the same account, or disconnect Google Drive in Settings, Account first.'
		});
	});

	it('strips only the callback params from the address', () => {
		expect(
			withoutCalendarReturn(new URL('https://x.test/settings/connections?tab=a&status=ok&reason=r'))
		).toBe('/settings/connections?tab=a');
		expect(withoutCalendarReturn(new URL('https://x.test/settings/connections?status=ok'))).toBe(
			'/settings/connections'
		);
	});
});
