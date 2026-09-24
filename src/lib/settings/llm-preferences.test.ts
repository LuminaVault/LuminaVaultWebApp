import { describe, expect, it, vi } from 'vitest';
import type { RequestOptions } from '#lib/api/client.js';
import type { LLMPreferencesGetResponse } from '#lib/settings/types.js';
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

	describe('the managed label is not a model', () => {
		// What the server really answers under managed: the brain label in
		// primaryModel, not a model id.
		const labelledManaged: LLMPreferencesGetResponse = {
			...managedResponse,
			primaryModel: 'LuminaVault Brain · Auto'
		};

		class RoutedApi implements LlmPreferencesApi {
			calls: { path: string; options?: RequestOptions }[] = [];

			async request<T>(path: string, options?: RequestOptions): Promise<T> {
				this.calls.push({ path, options });
				if (path.startsWith('/v1/me/providers/')) {
					return {
						models: [{ id: 'openai/gpt-4o-mini', displayName: 'GPT-4o mini' }]
					} as T;
				}
				if (options?.method === 'PUT') {
					return { ...(options.body as object), allowedProviders: [], blockedProviders: [] } as T;
				}
				return labelledManaged as T;
			}
		}

		it('does not hold the label as the model after a managed load', async () => {
			const vm = new LlmPreferencesViewModel(new RoutedApi());

			await vm.load();

			expect(vm.primaryModel).toBe('');
		});

		it('switching to byok picks a real model from the catalog', async () => {
			const api = new RoutedApi();
			const vm = new LlmPreferencesViewModel(api);
			await vm.load();

			vm.setMode('byok');

			await vi.waitFor(() => expect(vm.primaryModel).toBe('openai/gpt-4o-mini'));
			expect(api.calls.some((c) => c.path === '/v1/me/providers/openRouter/models')).toBe(true);
		});

		it('a byok save after managed never sends the label', async () => {
			const api = new RoutedApi();
			const vm = new LlmPreferencesViewModel(api);
			await vm.load();
			vm.setMode('byok');
			await vi.waitFor(() => expect(vm.primaryModel).not.toBe(''));

			await vm.save();

			const put = api.calls.find((c) => c.options?.method === 'PUT');
			expect((put?.options?.body as { primaryModel: string }).primaryModel).toBe(
				'openai/gpt-4o-mini'
			);
		});
	});
});
