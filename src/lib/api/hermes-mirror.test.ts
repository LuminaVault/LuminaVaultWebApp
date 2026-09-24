import { describe, expect, it } from 'vitest';
import type { RequestOptions } from '#lib/api/client.js';
import { APIError } from '#lib/api/errors.js';
import {
	HERMES_DASHBOARD_FIX_HINT,
	createHermesVault,
	dashboardBlocked,
	describeHermesMirrorError,
	getMirrorStatus,
	hermesMirrorErrorCode,
	hermesMirrorPaths,
	importHermesSessions,
	importHermesVault,
	installCompileJob,
	listMirroredJobs,
	listMirroredSkills,
	setMirroredSkillEnabled,
	syncMirror,
	type HermesMirrorApi,
	type HermesMirrorStatus
} from './hermes-mirror';

class FakeApi implements HermesMirrorApi {
	calls: { path: string; options?: RequestOptions }[] = [];

	constructor(private readonly response: unknown = {}) {}

	async request<T>(path: string, options?: RequestOptions): Promise<T> {
		this.calls.push({ path, options });
		return this.response as T;
	}
}

/** The 502 the server sends for a probe failure: bare Hummingbird envelope. */
function serverError(code: string, status = 502) {
	return APIError.httpError(
		status,
		new TextEncoder().encode(JSON.stringify({ error: { message: code } }))
	);
}

const status: HermesMirrorStatus = {
	transport: 'remote',
	lastStatus: 'ok',
	lastSyncAt: '2026-09-03T08:00:00Z',
	skillsCount: 4,
	jobsCount: 2,
	vaultFilesCount: 120,
	vaultState: 'imported',
	sessionsImported: 30,
	dashboard: {
		reachable: true,
		authMode: 'bearer',
		skillsWrite: true,
		cron: true,
		fs: true,
		sessions: true
	}
};

describe('hermes mirror routes', () => {
	it('reads status from GET /v1/hermes/mirror/status', async () => {
		const api = new FakeApi(status);
		await expect(getMirrorStatus(api)).resolves.toEqual(status);
		expect(api.calls).toEqual([{ path: '/v1/hermes/mirror/status', options: undefined }]);
	});

	it('syncs everything when no scope is given, and only the named scopes otherwise', async () => {
		const api = new FakeApi(status);
		await syncMirror(api);
		await syncMirror(api, ['skills', 'jobs']);
		await syncMirror(api, []);

		expect(api.calls.map((c) => c.path)).toEqual(Array(3).fill('/v1/hermes/mirror/sync'));
		expect(api.calls[0]?.options).toEqual({ method: 'POST', bodyEncoding: 'json', body: {} });
		expect(api.calls[1]?.options?.body).toEqual({ scope: ['skills', 'jobs'] });
		expect(api.calls[2]?.options?.body).toEqual({});
	});

	it('lists mirrored skills and tolerates a missing array', async () => {
		await expect(listMirroredSkills(new FakeApi({ skills: [{ name: 'a' }] }))).resolves.toEqual([
			{ name: 'a' }
		]);
		await expect(listMirroredSkills(new FakeApi({}))).resolves.toEqual([]);
	});

	it('toggles a skill with PUT and an encoded name', async () => {
		const api = new FakeApi({ name: 'kb compile', enabled: false });
		await setMirroredSkillEnabled(api, 'kb compile', false);
		expect(api.calls[0]).toEqual({
			path: '/v1/hermes/mirror/skills/kb%20compile',
			options: { method: 'PUT', bodyEncoding: 'json', body: { enabled: false } }
		});
		expect(hermesMirrorPaths.skill('a/b')).toBe('/v1/hermes/mirror/skills/a%2Fb');
	});

	it('reads jobs and posts the compile job install', async () => {
		const api = new FakeApi({ source: 'snapshot', jobs: [] });
		await expect(listMirroredJobs(api)).resolves.toEqual({ source: 'snapshot', jobs: [] });
		await installCompileJob(api);
		expect(api.calls.map((c) => [c.path, c.options?.method])).toEqual([
			['/v1/hermes/mirror/jobs', undefined],
			['/v1/hermes/mirror/jobs/install-compile', 'POST']
		]);
	});

	it('imports a vault with a trimmed path, or with detection when the path is blank', async () => {
		const api = new FakeApi({});
		await importHermesVault(api, '  /srv/kb  ');
		await importHermesVault(api, '   ');
		await importHermesVault(api);
		expect(api.calls.map((c) => c.options?.body)).toEqual([{ vaultPath: '/srv/kb' }, {}, {}]);
		expect(api.calls.every((c) => c.path === '/v1/hermes/mirror/vault/import')).toBe(true);
	});

	it('creates a vault and imports sessions with POST', async () => {
		const api = new FakeApi({});
		await createHermesVault(api);
		await importHermesSessions(api);
		expect(api.calls).toEqual([
			{ path: '/v1/hermes/mirror/vault/create', options: { method: 'POST' } },
			{ path: '/v1/hermes/mirror/vault/import-sessions', options: { method: 'POST' } }
		]);
	});
});

describe('describeHermesMirrorError', () => {
	it('turns the OAuth-gate code into the loopback fix hint', () => {
		const copy = describeHermesMirrorError(
			serverError('hermes_dashboard_auth_mode_unsupported'),
			'fallback'
		);
		expect(copy).toContain(HERMES_DASHBOARD_FIX_HINT);
		expect(copy).toContain('127.0.0.1');
		expect(hermesMirrorErrorCode(serverError('hermes_dashboard_auth_mode_unsupported'))).toBe(
			'hermes_dashboard_auth_mode_unsupported'
		);
	});

	it.each([
		['hermes_vault_not_found', 404, 'No knowledge vault was found'],
		['hermes_mirror_busy', 409, 'already running'],
		['hermes_mirror_invalid_path', 400, 'absolute path'],
		['hermes_dashboard_unauthorized', 502, 'rejected the dashboard token'],
		['hermes_dashboard_unreachable', 502, 'could not reach'],
		['hermes_mirror_not_configured', 409, 'No Hermes is linked'],
		['hermes_skill_runs_on_hermes', 400, 'runs on your Hermes']
	])('maps %s to actionable copy', (code, httpStatus, expected) => {
		const copy = describeHermesMirrorError(serverError(code, httpStatus), 'fallback');
		expect(copy).toContain(expected);
		expect(copy).not.toBe(code);
	});

	it('falls back to the server message for unknown codes and to the fallback for network errors', () => {
		expect(describeHermesMirrorError(serverError('something_else'), 'fallback')).toBe(
			'something_else'
		);
		expect(hermesMirrorErrorCode(serverError('something_else'))).toBeNull();
		expect(describeHermesMirrorError(APIError.networkFailure(new Error('offline')), 'fb')).toBe(
			'fb'
		);
		expect(describeHermesMirrorError(new Error('boom'), 'fb')).toBe('boom');
	});
});

describe('dashboardBlocked', () => {
	it('is false without a probe and for a reachable bearer dashboard', () => {
		expect(dashboardBlocked(undefined)).toBe(false);
		expect(dashboardBlocked(status.dashboard)).toBe(false);
	});

	it('is true for oauth_only, unauthorized, unreachable and an unreachable bearer probe', () => {
		const base = status.dashboard!;
		expect(dashboardBlocked({ ...base, authMode: 'oauth_only' })).toBe(true);
		expect(dashboardBlocked({ ...base, authMode: 'unauthorized' })).toBe(true);
		expect(dashboardBlocked({ ...base, authMode: 'unreachable', reachable: false })).toBe(true);
		expect(dashboardBlocked({ ...base, reachable: false })).toBe(true);
	});
});
