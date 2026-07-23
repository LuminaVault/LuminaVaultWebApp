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
});
