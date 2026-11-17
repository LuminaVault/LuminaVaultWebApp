import { describe, expect, it } from 'vitest';
import type { RequestOptions } from '#lib/api/client.js';
import { APIError, isAPIError } from '#lib/api/errors.js';
import type { HermesMirrorApi, HermesMirrorStatus } from '#lib/api/hermes-mirror.js';
import type { TelemetryEvent, TelemetryProperties } from '#lib/telemetry/posthog.js';
import {
	describeDashboardIssue,
	HermesMirrorViewModel,
	type HermesMirrorAnalytics
} from './hermes-mirror.svelte';

type Responder = (options?: RequestOptions) => unknown;

/** Answers by `METHOD path`; anything unlisted throws so a test cannot pass by accident. */
class ScriptedApi implements HermesMirrorApi {
	calls: { path: string; options?: RequestOptions }[] = [];

	/** Each entry is a fixed answer, or a `Responder` that works one out. */
	constructor(private readonly table: Record<string, unknown>) {}

	async request<T>(path: string, options?: RequestOptions): Promise<T> {
		this.calls.push({ path, options });
		const key = `${options?.method ?? 'GET'} ${path}`;
		if (!(key in this.table)) throw new Error(`unscripted ${key}`);
		const entry = this.table[key];
		const value = typeof entry === 'function' ? (entry as Responder)(options) : entry;
		if (value instanceof Error) throw value;
		if (isAPIError(value)) throw value;
		return value as T;
	}
}

class RecordingAnalytics implements HermesMirrorAnalytics {
	events: { event: TelemetryEvent; properties?: TelemetryProperties }[] = [];
	capture(event: TelemetryEvent, properties?: TelemetryProperties): void {
		this.events.push({ event, properties });
	}
}

function serverError(code: string, status = 502) {
	return APIError.httpError(
		status,
		new TextEncoder().encode(JSON.stringify({ error: { message: code } }))
	);
}

const bearer: HermesMirrorStatus = {
	transport: 'remote',
	lastStatus: 'ok',
	lastSyncAt: '2026-09-03T08:00:00Z',
	skillsCount: 3,
	jobsCount: 1,
	vaultFilesCount: 42,
	vaultState: 'detected',
	vaultPath: '/home/hermes/kb',
	sessionsImported: 0,
	dashboard: {
		reachable: true,
		authMode: 'bearer',
		skillsWrite: true,
		cron: true,
		fs: true,
		sessions: true
	}
};

const STATUS = 'GET /v1/hermes/mirror/status';

describe('HermesMirrorViewModel.load', () => {
	it('is ready with the status for a bearer dashboard and allows writes', async () => {
		const vm = new HermesMirrorViewModel(new ScriptedApi({ [STATUS]: bearer }));
		await vm.load();
		expect(vm.viewState).toEqual({ kind: 'ready', status: bearer });
		expect(vm.canWrite).toBe(true);
		expect(vm.dashboardIssue).toBeNull();
		expect(vm.hasCompileJob).toBe(false);
	});

	it('surfaces the OAuth gate as a dashboard issue with the loopback hint and blocks writes', async () => {
		const status: HermesMirrorStatus = {
			...bearer,
			dashboard: { ...bearer.dashboard!, authMode: 'oauth_only', fs: false, cron: false }
		};
		const vm = new HermesMirrorViewModel(new ScriptedApi({ [STATUS]: status }));
		await vm.load();
		expect(vm.canWrite).toBe(false);
		expect(vm.dashboardIssue?.title).toContain('sign-in page');
		expect(vm.dashboardIssue?.hint).toContain('127.0.0.1');
	});

	it('treats transport "none" and hermes_mirror_not_configured as unlinked', async () => {
		const none = new HermesMirrorViewModel(
			new ScriptedApi({ [STATUS]: { ...bearer, transport: 'none' } })
		);
		await none.load();
		expect(none.viewState).toEqual({ kind: 'unlinked' });

		const notConfigured = new HermesMirrorViewModel(
			new ScriptedApi({ [STATUS]: serverError('hermes_mirror_not_configured', 409) })
		);
		await notConfigured.load();
		expect(notConfigured.viewState).toEqual({ kind: 'unlinked' });
	});

	it('reports other failures as an error state with readable copy', async () => {
		const vm = new HermesMirrorViewModel(
			new ScriptedApi({ [STATUS]: APIError.networkFailure(new Error('offline')) })
		);
		await vm.load();
		expect(vm.viewState).toEqual({ kind: 'error', message: 'Network unavailable.' });
	});
});

describe('HermesMirrorViewModel actions', () => {
	it('sync posts, replaces the status, captures and reports the counts', async () => {
		const synced: HermesMirrorStatus = { ...bearer, skillsCount: 5, jobsCount: 2 };
		const api = new ScriptedApi({ [STATUS]: bearer, 'POST /v1/hermes/mirror/sync': synced });
		const analytics = new RecordingAnalytics();
		const vm = new HermesMirrorViewModel(api, analytics);
		await vm.load();

		await vm.sync();

		expect(vm.status).toEqual(synced);
		expect(vm.notice).toEqual({
			tone: 'success',
			message: 'Synced — 5 skills, 2 jobs, 42 vault files.'
		});
		expect(vm.busy).toBeNull();
		expect(analytics.events).toEqual([
			{
				event: 'web_mirror_sync',
				properties: { status: 'ok', skills: 5, jobs: 2, vaultFiles: 42 }
			}
		]);
		expect(api.calls.at(-1)?.options?.body).toEqual({});
	});

	it('a partial sync is reported as a problem, with the server reason', async () => {
		const partial: HermesMirrorStatus = {
			...bearer,
			lastStatus: 'partial',
			lastError: 'jobs: hermes_dashboard_unreachable'
		};
		const vm = new HermesMirrorViewModel(
			new ScriptedApi({ [STATUS]: bearer, 'POST /v1/hermes/mirror/sync': partial })
		);
		await vm.load();
		await vm.sync();
		expect(vm.notice?.tone).toBe('error');
		expect(vm.notice?.message).toContain('jobs: hermes_dashboard_unreachable');
	});

	it('import vault sends the typed path, refreshes counts and mentions truncation', async () => {
		const imported: HermesMirrorStatus = { ...bearer, vaultState: 'imported', vaultFilesCount: 40 };
		let statusCalls = 0;
		const api = new ScriptedApi({
			[STATUS]: () => (statusCalls++ === 0 ? bearer : imported),
			'POST /v1/hermes/mirror/vault/import': {
				vaultPath: '/srv/kb',
				scanned: 50,
				imported: 40,
				skipped: 8,
				failed: 2,
				truncated: true
			}
		});
		const analytics = new RecordingAnalytics();
		const vm = new HermesMirrorViewModel(api, analytics);
		await vm.load();
		vm.vaultPathInput = ' /srv/kb ';

		await vm.importVault();

		expect(api.calls[1]?.options?.body).toEqual({ vaultPath: '/srv/kb' });
		expect(vm.status?.vaultState).toBe('imported');
		expect(vm.notice).toEqual({
			tone: 'error',
			message:
				'Imported 40 of 50 files, 2 failed from /srv/kb. More remain — run Import vault again to continue.'
		});
		expect(analytics.events[0]?.event).toBe('web_mirror_vault_import');
	});

	it('create vault, import sessions and install compile each capture their event', async () => {
		const api = new ScriptedApi({
			[STATUS]: bearer,
			'POST /v1/hermes/mirror/vault/create': {
				vaultPath: '/home/hermes/kb',
				alreadyExisted: false,
				createdDirectories: ['raw', 'wiki', '.kb'],
				installedSkills: ['kb-compile', 'kb-ask']
			},
			'POST /v1/hermes/mirror/vault/import-sessions': {
				sessionsImported: 12,
				sessionsSkipped: 1,
				filesWritten: 12,
				truncated: false,
				compileTriggered: true
			},
			'POST /v1/hermes/mirror/jobs/install-compile': {
				jobID: 'job-1',
				schedule: '0 3 * * *',
				created: true
			}
		});
		const analytics = new RecordingAnalytics();
		const vm = new HermesMirrorViewModel(api, analytics);
		await vm.load();

		await vm.createVault();
		expect(vm.notice?.message).toBe('Created a vault at /home/hermes/kb and installed 2 skills.');
		await vm.importSessions();
		expect(vm.notice?.message).toBe(
			'Imported 12 sessions as 12 files, skipped 1. Compile started.'
		);
		await vm.installCompile();
		expect(vm.notice?.message).toBe('Nightly compile installed on your Hermes (0 3 * * *).');

		expect(analytics.events.map((e) => e.event)).toEqual([
			'web_mirror_vault_create',
			'web_mirror_sessions_import',
			'web_mirror_compile_installed'
		]);
	});

	it('a failed action shows the mapped copy, captures nothing and clears busy', async () => {
		const api = new ScriptedApi({
			[STATUS]: bearer,
			'POST /v1/hermes/mirror/vault/import': serverError('hermes_vault_not_found', 404)
		});
		const analytics = new RecordingAnalytics();
		const vm = new HermesMirrorViewModel(api, analytics);
		await vm.load();

		await vm.importVault();

		expect(vm.notice?.tone).toBe('error');
		expect(vm.notice?.message).toContain('No knowledge vault was found');
		expect(vm.busy).toBeNull();
		expect(analytics.events).toEqual([]);
	});

	it('ignores a second action while one is running', async () => {
		let release!: (value: HermesMirrorStatus) => void;
		const api = new ScriptedApi({
			[STATUS]: bearer,
			'POST /v1/hermes/mirror/sync': () =>
				new Promise<HermesMirrorStatus>((resolve) => {
					release = resolve;
				})
		});
		const vm = new HermesMirrorViewModel(api, new RecordingAnalytics());
		await vm.load();

		const first = vm.sync();
		expect(vm.busy).toBe('sync');
		await vm.installCompile();
		expect(api.calls.filter((c) => c.path.endsWith('/install-compile'))).toHaveLength(0);

		release(bearer);
		await first;
		expect(vm.busy).toBeNull();
	});
});

describe('describeDashboardIssue', () => {
	it('is null without a probe or with a healthy bearer dashboard', () => {
		expect(describeDashboardIssue(undefined)).toBeNull();
		expect(describeDashboardIssue(bearer.dashboard)).toBeNull();
	});

	it('names each failure mode', () => {
		const base = bearer.dashboard!;
		expect(describeDashboardIssue({ ...base, authMode: 'unauthorized' })?.title).toContain(
			'rejected'
		);
		expect(
			describeDashboardIssue({ ...base, authMode: 'unreachable', reachable: false })?.hint
		).toContain('127.0.0.1');
		expect(describeDashboardIssue({ ...base, reachable: false })?.title).toContain(
			'did not answer'
		);
	});
});
