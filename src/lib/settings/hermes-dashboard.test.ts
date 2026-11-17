import { describe, expect, it } from 'vitest';
import type { RequestOptions } from '#lib/api/client.js';
import { APIError, isAPIError } from '#lib/api/errors.js';
import type { HermesCronListResponse, HermesDashboardApi } from '#lib/api/hermes-dashboard.js';
import type { TelemetryEvent, TelemetryProperties } from '#lib/telemetry/posthog.js';
import { HermesDashboardViewModel, type HermesDashboardAnalytics } from './hermes-dashboard.svelte';

type Responder = (options?: RequestOptions) => unknown;

/** Answers by `METHOD path`; anything unlisted throws so nothing passes by accident. */
class ScriptedApi implements HermesDashboardApi {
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

class RecordingAnalytics implements HermesDashboardAnalytics {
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

const CONFIG = 'PUT /v1/me/hermes/cron/config';

const listed: HermesCronListResponse = {
	source: 'byo',
	jobs: [{ id: 'compile', name: 'Nightly compile', schedule: '0 3 * * *' }]
};

function vmWith(entry: unknown) {
	const api = new ScriptedApi({ [CONFIG]: entry });
	const analytics = new RecordingAnalytics();
	const vm = new HermesDashboardViewModel(api, analytics);
	vm.urlInput = 'https://hermes.example.com';
	vm.tokenInput = 'sekrit';
	return { vm, api, analytics };
}

describe('HermesDashboardViewModel.save', () => {
	it('sends the pair and reports the bearer probe on success', async () => {
		const { vm, api, analytics } = vmWith(listed);

		await vm.save();

		expect(api.calls[0].options?.body).toEqual({
			dashboardUrl: 'https://hermes.example.com',
			dashboardToken: 'sekrit'
		});
		expect(vm.outcome?.tone).toBe('success');
		expect(vm.outcome?.mode).toBe('bearer');
		expect(vm.hasSavedCredentials).toBe(true);
		expect(vm.linkedUrl).toBe('https://hermes.example.com');
		expect(vm.saving).toBe(false);
		expect(analytics.events).toEqual([
			{ event: 'web_hermes_dashboard_linked', properties: { mode: 'bearer', ok: true } }
		]);
	});

	it('clears the token field the moment the request settles', async () => {
		const { vm } = vmWith(listed);

		await vm.save();

		expect(vm.tokenInput).toBe('');
	});

	it('clears the token after a failed probe too', async () => {
		const { vm } = vmWith(serverError('hermes_dashboard_auth_mode_unsupported'));

		await vm.save();

		expect(vm.tokenInput).toBe('');
	});

	it('never lets the token reach telemetry', async () => {
		const { vm, analytics } = vmWith(listed);

		await vm.save();

		const serialised = JSON.stringify(analytics.events);
		expect(serialised).not.toContain('sekrit');
		expect(serialised).not.toContain('hermes.example.com');
	});

	it('never echoes the token back through the outcome', async () => {
		const { vm } = vmWith(serverError('byo_cron_http_401'));

		await vm.save();

		expect(JSON.stringify(vm.outcome)).not.toContain('sekrit');
	});

	/* One case per HermesDashboardAuthMode, since each has its own fix. */

	it('explains the loopback fix for a dashboard behind the OAuth gate', async () => {
		const { vm, analytics } = vmWith(serverError('hermes_dashboard_auth_mode_unsupported'));

		await vm.save();

		expect(vm.outcome?.mode).toBe('oauth_only');
		expect(vm.outcome?.hint).toContain('127.0.0.1');
		expect(vm.outcome?.code).toBe('hermes_dashboard_auth_mode_unsupported');
		expect(analytics.events[0].properties).toEqual({ mode: 'oauth_only', ok: false });
	});

	it('reports a rejected token as unauthorized', async () => {
		const { vm } = vmWith(serverError('byo_cron_http_401'));

		await vm.save();

		expect(vm.outcome?.mode).toBe('unauthorized');
	});

	it('reports a silent dashboard as unreachable', async () => {
		const { vm } = vmWith(serverError('hermes_dashboard_unreachable'));

		await vm.save();

		expect(vm.outcome?.mode).toBe('unreachable');
	});

	it('still counts the credentials as stored after a failed probe', async () => {
		// The handler seals the pair *before* it probes, so the row exists even
		// when the probe fails — the form must not claim otherwise.
		const { vm } = vmWith(serverError('hermes_dashboard_auth_mode_unsupported'));

		await vm.save();

		expect(vm.hasSavedCredentials).toBe(true);
		expect(vm.linkedUrl).toBe('https://hermes.example.com');
	});

	it('surfaces a network failure instead of a generic sentence', async () => {
		const { vm } = vmWith(() => {
			throw new Error('Failed to fetch');
		});

		await vm.save();

		expect(vm.outcome?.tone).toBe('error');
		expect(vm.outcome?.hint).toBe('Failed to fetch');
	});

	it('surfaces an unmapped server code verbatim', async () => {
		const { vm } = vmWith(serverError('hermes_mirror_invalid_response'));

		await vm.save();

		expect(vm.outcome?.hint).toContain('hermes_mirror_invalid_response');
	});
});

describe('HermesDashboardViewModel validation', () => {
	it('refuses a URL with no scheme without touching the network', async () => {
		const api = new ScriptedApi({});
		const vm = new HermesDashboardViewModel(api, new RecordingAnalytics());
		vm.urlInput = 'hermes.example.com';
		vm.tokenInput = 'sekrit';

		await vm.save();

		expect(api.calls).toEqual([]);
		expect(vm.urlError).toContain('not a URL');
		expect(vm.outcome).toBeNull();
	});

	it('refuses a non-http scheme', async () => {
		const api = new ScriptedApi({});
		const vm = new HermesDashboardViewModel(api, new RecordingAnalytics());
		vm.urlInput = 'ftp://hermes.example.com';
		vm.tokenInput = 'sekrit';

		await vm.save();

		expect(api.calls).toEqual([]);
		expect(vm.urlError).toContain('https://');
	});

	it('asks for the token rather than sending an empty one', async () => {
		const api = new ScriptedApi({});
		const vm = new HermesDashboardViewModel(api, new RecordingAnalytics());
		vm.urlInput = 'https://hermes.example.com';
		vm.tokenInput = '';

		await vm.save();

		expect(api.calls).toEqual([]);
		expect(vm.outcome?.title).toContain('dashboard token');
		expect(vm.canSubmit).toBe(false);
	});

	it('clears a stale URL error once a good URL is saved', async () => {
		const { vm } = vmWith(listed);
		vm.urlInput = 'nonsense';
		await vm.save();
		expect(vm.urlError).not.toBeNull();

		vm.urlInput = 'https://hermes.example.com';
		vm.tokenInput = 'sekrit';
		await vm.save();

		expect(vm.urlError).toBeNull();
		expect(vm.outcome?.tone).toBe('success');
	});

	it('exposes the api_server-port warning without blocking the save', () => {
		const vm = new HermesDashboardViewModel(new ScriptedApi({}), new RecordingAnalytics());
		vm.urlInput = 'https://hermes.example.com:8642';

		expect(vm.urlWarnings.map((w) => w.kind)).toEqual(['api-server-port']);
		vm.tokenInput = 'sekrit';
		expect(vm.canSubmit).toBe(true);
	});

	it('ignores a second submit while one is in flight', async () => {
		let release: (() => void) | undefined;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const api: HermesDashboardApi = {
			calls: 0,
			async request<T>() {
				(this as { calls: number }).calls += 1;
				await gate;
				return listed as T;
			}
		} as HermesDashboardApi & { calls: number };

		const vm = new HermesDashboardViewModel(api, new RecordingAnalytics());
		vm.urlInput = 'https://hermes.example.com';
		vm.tokenInput = 'sekrit';

		const first = vm.save();
		await vm.save();
		release?.();
		await first;

		expect((api as unknown as { calls: number }).calls).toBe(1);
	});

	it('drops the previous outcome when the URL is edited again', async () => {
		const { vm } = vmWith(listed);
		await vm.save();
		expect(vm.outcome).not.toBeNull();

		vm.dismissOutcome();

		expect(vm.outcome).toBeNull();
	});
});
