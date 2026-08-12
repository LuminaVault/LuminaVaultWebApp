import { describe, expect, it } from 'vitest';
import type { RequestOptions } from '$lib/api/client';
import type { LLMPreferencesGetResponse } from '$lib/settings/types';
import { LlmPreferencesViewModel, type LlmPreferencesApi } from './llm-preferences.svelte';

const managedResponse: LLMPreferencesGetResponse = {
	mode: 'managed',
	primaryProvider: 'openRouter',
	primaryModel: 'deepseek/deepseek-v4-flash',
	fallbackChain: [],
	allowedProviders: [],
	blockedProviders: []
};

class FakeLlmPreferencesApi implements LlmPreferencesApi {
	calls: { path: string; options?: RequestOptions }[] = [];

	async request<T>(path: string, options?: RequestOptions): Promise<T> {
		this.calls.push({ path, options });
		return managedResponse as T;
	}
}

describe('LlmPreferencesViewModel', () => {
	it('renders the generic brain label under managed (model stays private)', async () => {
		const vm = new LlmPreferencesViewModel(new FakeLlmPreferencesApi());

		await vm.load();

		expect(vm.poweringLabel).toBe('LuminaVault Brain · Auto — managed, no API key needed');
		expect(vm.poweringLabel).not.toContain('deepseek');
	});

	it('does not send managed provider or model policy', async () => {
		const api = new FakeLlmPreferencesApi();
		const vm = new LlmPreferencesViewModel(api);
		await vm.load();
		vm.setMode('byok');
		vm.setMode('managed');

		const saved = await vm.save();

		expect(saved).toBe(true);
		expect(api.calls.at(-1)?.options?.body).toEqual({
			mode: 'managed',
			primaryProvider: 'custom',
			primaryModel: '',
			fallbackChain: []
		});
	});

	it('saves a custom OpenAI-compatible endpoint as hostURL plus optional key', async () => {
		const api = new FakeLlmPreferencesApi();
		const vm = new LlmPreferencesViewModel(api);
		await vm.load();
		vm.setMode('byok');
		vm.setProvider('custom');
		vm.setPrimaryModel('nvidia/nemotron-3-super-120b-a12b');
		vm.baseUrlInput = 'https://integrate.api.nvidia.com';
		vm.apiKeyInput = 'nvapi-test';

		const saved = await vm.save();

		expect(saved).toBe(true);
		const put = api.calls.find((call) => call.path === '/v1/me/providers/custom');
		expect(put?.options?.method).toBe('PUT');
		expect(put?.options?.body).toEqual({
			kind: 'hostURL',
			baseUrl: 'https://integrate.api.nvidia.com',
			apiKey: 'nvapi-test'
		});
		expect(vm.apiKeyInput).toBe('');
	});
});
