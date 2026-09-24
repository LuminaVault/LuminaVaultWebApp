import { describe, expect, it } from 'vitest';
import type { RequestOptions } from '#lib/api/client.js';
import { APIError } from '#lib/api/errors.js';
import type { HermesConfigGetResponse } from '#lib/settings/types.js';
import { HermesConfigViewModel, type HermesConfigApi } from './hermes-config.svelte';

class FakeHermesConfigApi implements HermesConfigApi {
	calls: { path: string; options?: RequestOptions }[] = [];

	constructor(private readonly response: HermesConfigGetResponse) {}

	async request<T>(path: string, options?: RequestOptions): Promise<T> {
		this.calls.push({ path, options });
		return this.response as T;
	}
}

class ThrowingHermesConfigApi implements HermesConfigApi {
	constructor(private readonly error: unknown) {}

	async request<T>(): Promise<T> {
		throw this.error;
	}
}

const existingWithAuth: HermesConfigGetResponse = {
	baseUrl: 'https://hermes.example.com',
	hasAuthHeader: true
};

describe('HermesConfigViewModel', () => {
	it('blocks saving an existing authenticated config with blank hidden credentials', async () => {
		const api = new FakeHermesConfigApi(existingWithAuth);
		const vm = new HermesConfigViewModel(api);

		vm.startEditing(existingWithAuth);
		vm.baseUrlInput = 'https://new-hermes.example.com';
		await vm.save();

		expect(api.calls).toHaveLength(0);
		expect(vm.error).toContain('Enter the Hermes authentication credentials again');
		expect(vm.isWorking).toBe(false);
	});

	it('sends an explicit empty auth header when the user chooses None', async () => {
		const api = new FakeHermesConfigApi({
			baseUrl: 'https://hermes.example.com',
			hasAuthHeader: false
		});
		const vm = new HermesConfigViewModel(api);

		vm.startEditing(existingWithAuth);
		vm.authMode = 'none';
		await vm.save();

		expect(api.calls).toHaveLength(1);
		expect(api.calls[0]?.path).toBe('/v1/settings/hermes');
		expect(api.calls[0]?.options?.body).toEqual({
			baseUrl: 'https://hermes.example.com',
			authHeader: ''
		});
	});

	it('saves a freshly entered bearer token for an existing config', async () => {
		const api = new FakeHermesConfigApi(existingWithAuth);
		const vm = new HermesConfigViewModel(api);

		vm.startEditing(existingWithAuth);
		vm.bearerToken = 'new-token';
		await vm.save();

		expect(api.calls).toHaveLength(1);
		expect(api.calls[0]?.options?.body).toEqual({
			baseUrl: 'https://hermes.example.com',
			authHeader: 'Bearer new-token'
		});
	});

	it('warns while the user types a dashboard URL', () => {
		const vm = new HermesConfigViewModel(new FakeHermesConfigApi(existingWithAuth));

		vm.startEditing(null);
		vm.baseUrlInput = 'https://hermes.example.com:9119';

		expect(vm.urlWarnings.map((w) => w.kind)).toContain('dashboard-port');
	});

	it('warns while the user types a tailnet URL', () => {
		const vm = new HermesConfigViewModel(new FakeHermesConfigApi(existingWithAuth));

		vm.startEditing(null);
		vm.baseUrlInput = 'http://100.105.117.67:8642';

		expect(vm.urlWarnings.map((w) => w.kind)).toContain('tailnet');
	});

	it('stays quiet for a well-formed URL', () => {
		const vm = new HermesConfigViewModel(new FakeHermesConfigApi(existingWithAuth));

		vm.startEditing(null);
		vm.baseUrlInput = 'https://hermes.example.com';

		expect(vm.urlWarnings).toEqual([]);
	});

	// The server returns 502 for every probe failure with the real code in a
	// Hummingbird `{"error":{"message":…}}` envelope, so the status code alone
	// says nothing useful — the copy has to come from the body.
	it('turns a bare test error code into actionable copy', async () => {
		const api = new ThrowingHermesConfigApi(
			APIError.httpError(
				502,
				new TextEncoder().encode(JSON.stringify({ error: { message: 'http_4xx' } }))
			)
		);
		const vm = new HermesConfigViewModel(api);

		await vm.test();

		expect(vm.error).toContain('8642');
		expect(vm.error).not.toBe('http_4xx');
	});

	it('falls back to the raw message for codes it does not recognise', async () => {
		const api = new ThrowingHermesConfigApi(
			APIError.httpError(
				502,
				new TextEncoder().encode(JSON.stringify({ error: { message: 'something_else' } }))
			)
		);
		const vm = new HermesConfigViewModel(api);

		await vm.test();

		expect(vm.error).toBe('something_else');
	});
});
