import { describe, expect, it } from 'vitest';
import type { RequestOptions } from '$lib/api/client';
import type { HermesConfigGetResponse } from '$lib/settings/types';
import { HermesConfigViewModel, type HermesConfigApi } from './hermes-config.svelte';

class FakeHermesConfigApi implements HermesConfigApi {
	calls: { path: string; options?: RequestOptions }[] = [];

	constructor(private readonly response: HermesConfigGetResponse) {}

	async request<T>(path: string, options?: RequestOptions): Promise<T> {
		this.calls.push({ path, options });
		return this.response as T;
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
});
