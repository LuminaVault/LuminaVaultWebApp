import { describe, expect, it } from 'vitest';
import type { RequestOptions } from '#lib/api/client.js';
import { APIError } from '#lib/api/errors.js';
import {
	checkDashboardUrl,
	describeDashboardLinkFailure,
	describeDashboardLinkSuccess,
	hermesDashboardPaths,
	inspectDashboardUrl,
	linkHermesDashboard,
	type HermesCronListResponse,
	type HermesDashboardApi
} from './hermes-dashboard';

class FakeApi implements HermesDashboardApi {
	calls: { path: string; options?: RequestOptions }[] = [];

	constructor(private readonly response: unknown = {}) {}

	async request<T>(path: string, options?: RequestOptions): Promise<T> {
		this.calls.push({ path, options });
		return this.response as T;
	}
}

/** The 502 the server sends for a failed probe: bare Hummingbird envelope. */
function serverError(code: string, status = 502) {
	return APIError.httpError(
		status,
		new TextEncoder().encode(JSON.stringify({ error: { message: code } }))
	);
}

const jobs: HermesCronListResponse = {
	source: 'byo',
	jobs: [
		{ id: 'compile', name: 'Nightly compile', schedule: '0 3 * * *' },
		{ id: 'digest', name: 'Digest', schedule: '0 8 * * *' }
	]
};

describe('linkHermesDashboard', () => {
	it('PUTs the pair to the documented route', async () => {
		const api = new FakeApi(jobs);

		const response = await linkHermesDashboard(api, 'https://hermes.example.com', 'sekrit');

		expect(response).toEqual(jobs);
		expect(api.calls).toHaveLength(1);
		expect(api.calls[0].path).toBe('/v1/me/hermes/cron/config');
		expect(hermesDashboardPaths.config()).toBe('/v1/me/hermes/cron/config');
		expect(api.calls[0].options?.method).toBe('PUT');
		expect(api.calls[0].options?.body).toEqual({
			dashboardUrl: 'https://hermes.example.com',
			dashboardToken: 'sekrit'
		});
	});

	it('trims the URL but never the token', async () => {
		const api = new FakeApi(jobs);

		await linkHermesDashboard(api, '  https://hermes.example.com  ', '  padded  ');

		expect(api.calls[0].options?.body).toEqual({
			dashboardUrl: 'https://hermes.example.com',
			dashboardToken: '  padded  '
		});
	});

	it('propagates the server error rather than swallowing it', async () => {
		const failing: HermesDashboardApi = {
			request: () => Promise.reject(serverError('hermes_dashboard_auth_mode_unsupported'))
		};

		await expect(linkHermesDashboard(failing, 'https://h.example', 't')).rejects.toBeTruthy();
	});
});

describe('checkDashboardUrl', () => {
	it('accepts an https URL', () => {
		expect(checkDashboardUrl(' https://hermes.example.com ')).toEqual({
			ok: true,
			url: 'https://hermes.example.com'
		});
	});

	it('accepts http, which a tailnet or a local LuminaVault still allows', () => {
		expect(checkDashboardUrl('http://100.100.1.2:9119')).toEqual({
			ok: true,
			url: 'http://100.100.1.2:9119'
		});
	});

	it('rejects an empty field', () => {
		const result = checkDashboardUrl('   ');
		expect(result.ok).toBe(false);
		expect(result.ok === false && result.reason).toBe('empty');
	});

	it('rejects junk that is not a URL at all', () => {
		const result = checkDashboardUrl('hermes dashboard pls');
		expect(result.ok).toBe(false);
		expect(result.ok === false && result.reason).toBe('unparseable');
		expect(result.ok === false && result.message).toContain('https://');
	});

	it('rejects a bare host with no scheme', () => {
		expect(checkDashboardUrl('hermes.example.com').ok).toBe(false);
	});

	it.each(['ftp://hermes.example.com', 'file:///etc/passwd', 'javascript:alert(1)'])(
		'rejects the %s scheme',
		(raw) => {
			const result = checkDashboardUrl(raw);
			expect(result.ok).toBe(false);
			expect(result.ok === false && result.reason).not.toBe('empty');
		}
	);

	it('rejects an http URL with no hostname', () => {
		const result = checkDashboardUrl('http://');
		expect(result.ok).toBe(false);
	});
});

describe('inspectDashboardUrl', () => {
	it('says nothing about an https dashboard on a public host', () => {
		expect(inspectDashboardUrl('https://hermes.example.com')).toEqual([]);
	});

	it('flags the api_server port pasted into the dashboard field', () => {
		const warnings = inspectDashboardUrl('https://hermes.example.com:8642');
		expect(warnings.map((w) => w.kind)).toEqual(['api-server-port']);
		expect(warnings[0].message).toContain('8642');
	});

	it('does not flag 9119, which is the dashboard the field is asking for', () => {
		expect(inspectDashboardUrl('https://hermes.example.com:9119')).toEqual([]);
	});

	it('flags a tailnet host', () => {
		expect(inspectDashboardUrl('http://100.100.1.2:9119').map((w) => w.kind)).toEqual(['tailnet']);
	});

	it('flags plain http on a public host', () => {
		expect(inspectDashboardUrl('http://hermes.example.com').map((w) => w.kind)).toEqual([
			'insecure-scheme'
		]);
	});

	it('stays quiet while the field is still being typed', () => {
		expect(inspectDashboardUrl('http')).toEqual([]);
		expect(inspectDashboardUrl('')).toEqual([]);
	});
});

describe('describeDashboardLinkSuccess', () => {
	it('reports the bearer mode and the jobs the dashboard listed', () => {
		const outcome = describeDashboardLinkSuccess(jobs);
		expect(outcome.tone).toBe('success');
		expect(outcome.mode).toBe('bearer');
		expect(outcome.hint).toContain('2 scheduled jobs');
		expect(outcome.code).toBeNull();
	});

	it('singularises one job and tolerates none', () => {
		expect(describeDashboardLinkSuccess({ source: 'byo', jobs: [jobs.jobs[0]] }).hint).toContain(
			'1 scheduled job'
		);
		expect(describeDashboardLinkSuccess({ source: 'byo', jobs: [] }).hint).toContain(
			'0 scheduled jobs'
		);
	});

	it('says a managed container wins when the server answers `managed`', () => {
		const outcome = describeDashboardLinkSuccess({ source: 'managed', jobs: [] });
		expect(outcome.tone).toBe('success');
		expect(outcome.hint).toContain('managed');
	});
});

describe('describeDashboardLinkFailure', () => {
	it('explains the loopback-behind-a-proxy fix for the OAuth gate', () => {
		const outcome = describeDashboardLinkFailure(
			serverError('hermes_dashboard_auth_mode_unsupported')
		);
		expect(outcome.mode).toBe('oauth_only');
		expect(outcome.tone).toBe('error');
		expect(outcome.title).toContain('sign-in page');
		expect(outcome.hint).toContain('127.0.0.1');
		expect(outcome.hint).toContain('reverse proxy or tunnel');
		expect(outcome.code).toBe('hermes_dashboard_auth_mode_unsupported');
	});

	it.each(['byo_cron_http_401', 'hermes_dashboard_unauthorized'])(
		'treats %s as a rejected token, not a broken bind',
		(code) => {
			const outcome = describeDashboardLinkFailure(serverError(code));
			expect(outcome.mode).toBe('unauthorized');
			expect(outcome.hint).toContain('token');
			expect(outcome.hint).not.toContain('127.0.0.1');
		}
	);

	it('tells an unreachable dashboard apart from a rejected one', () => {
		const outcome = describeDashboardLinkFailure(serverError('hermes_dashboard_unreachable'));
		expect(outcome.mode).toBe('unreachable');
		expect(outcome.title).toContain('did not answer');
	});

	it('reports any other upstream status with the status in the title', () => {
		const outcome = describeDashboardLinkFailure(serverError('byo_cron_http_503'));
		expect(outcome.mode).toBe('upstream');
		expect(outcome.title).toContain('503');
		expect(outcome.code).toBe('byo_cron_http_503');
	});

	it('surfaces an unmapped server code verbatim instead of inventing a cause', () => {
		const outcome = describeDashboardLinkFailure(serverError('hermes_mirror_invalid_response'));
		expect(outcome.hint).toContain('hermes_mirror_invalid_response');
		expect(outcome.code).toBe('hermes_mirror_invalid_response');
	});

	it('keeps the untyped 500 the SSRF guard produces readable', () => {
		const outcome = describeDashboardLinkFailure(
			APIError.httpError(500, new TextEncoder().encode(''))
		);
		expect(outcome.tone).toBe('error');
		expect(outcome.title).toBe('Hermes could not be linked.');
	});

	it('falls back to the message on a network failure with no envelope', () => {
		const outcome = describeDashboardLinkFailure(new Error('Failed to fetch'));
		expect(outcome.tone).toBe('error');
		expect(outcome.hint).toBe('Failed to fetch');
		expect(outcome.code).toBeNull();
	});

	it('still says something useful for a thrown non-Error', () => {
		const outcome = describeDashboardLinkFailure('boom');
		expect(outcome.hint).toContain('Check your connection');
	});
});
