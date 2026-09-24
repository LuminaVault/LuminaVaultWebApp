import { bumpLlmConfigVersion } from '#lib/chat/llm-config-version.js';
import type { RequestOptions } from '#lib/api/client.js';
import { friendlyLoadError } from '#lib/dashboard/format.js';
import { formatSettingsError } from '#lib/settings/errors.js';
import {
	providerNeedsApiKey,
	providerNeedsHostURL,
	type LLMBrainMode,
	type LLMPreferencesGetResponse,
	type ModelRouteDTO,
	type ProviderID
} from '#lib/settings/types.js';
import { session } from '#lib/stores/session.svelte.js';

export interface LlmPreferencesApi {
	request<T>(path: string, options?: RequestOptions): Promise<T>;
}

export class LlmPreferencesViewModel {
	isLoading = $state(true);
	isSaving = $state(false);
	isTesting = $state(false);
	modelsLoading = $state(false);
	error = $state<string | null>(null);
	testMessage = $state<string | null>(null);

	mode = $state<LLMBrainMode>('managed');
	primaryProvider = $state<ProviderID>('anthropic');
	primaryModel = $state('');
	fallbackChain = $state<ModelRouteDTO[]>([]);
	apiKeyInput = $state('');
	baseUrlInput = $state('');
	hasUnsavedChanges = $state(false);

	modelOptions = $state<{ id: string; label: string }[]>([]);

	private snapshot: LLMPreferencesGetResponse | null = null;
	private readonly api: LlmPreferencesApi;

	constructor(api: LlmPreferencesApi = session.api) {
		this.api = api;
	}

	get canSave(): boolean {
		if (!this.hasUnsavedChanges || this.isSaving) return false;
		if (this.mode === 'managed') return true;
		return this.primaryModel.trim().length > 0;
	}

	get poweringLabel(): string {
		if (this.mode === 'managed') {
			// The concrete model is server-owned and private under managed —
			// only the generic brain label is ever shown.
			return 'LuminaVault Brain · Auto — managed, no API key needed';
		}
		return `BYOK · ${this.primaryProvider} / ${this.primaryModel || '—'}`;
	}

	/**
	 * Auto (Smart) is OpenRouter-only: managed mode (system key) or BYOK with
	 * OpenRouter as the active provider. Mirrors the server's
	 * AUTO_REQUIRES_OPENROUTER gate.
	 */
	get isAutoRoutingAvailable(): boolean {
		return this.mode === 'managed' || this.primaryProvider === 'openRouter';
	}

	get needsHostURL(): boolean {
		return providerNeedsHostURL(this.primaryProvider);
	}

	get needsApiKey(): boolean {
		return providerNeedsApiKey(this.primaryProvider);
	}

	get apiKeyOptional(): boolean {
		return this.primaryProvider === 'custom';
	}

	async load(): Promise<void> {
		this.isLoading = true;
		this.error = null;
		try {
			const response = await this.api.request<LLMPreferencesGetResponse>('/v1/me/preferences/llm');
			this.apply(response);
			if (this.mode === 'byok') {
				await this.loadModels(this.primaryProvider);
			}
		} catch (err) {
			this.error = friendlyLoadError(err);
		} finally {
			this.isLoading = false;
		}
	}

	setMode(next: LLMBrainMode): void {
		this.mode = next;
		this.markDirty();
		// Coming from managed the model is empty (see `apply`), so fetching the
		// catalog is what gives BYOK a real model to start from.
		if (next === 'byok') void this.loadModels(this.primaryProvider);
	}

	setProvider(next: ProviderID): void {
		this.primaryProvider = next;
		this.apiKeyInput = '';
		if (!providerNeedsHostURL(next)) this.baseUrlInput = '';
		this.markDirty();
		void this.loadModels(next);
	}

	setPrimaryModel(next: string): void {
		this.primaryModel = next;
		this.markDirty();
	}

	addFallback(): void {
		this.fallbackChain = [...this.fallbackChain, { provider: this.primaryProvider, model: '' }];
		this.markDirty();
	}

	removeFallback(index: number): void {
		this.fallbackChain = this.fallbackChain.filter((_, i) => i !== index);
		this.markDirty();
	}

	updateFallback(index: number, patch: Partial<ModelRouteDTO>): void {
		this.fallbackChain = this.fallbackChain.map((row, i) =>
			i === index ? { ...row, ...patch } : row
		);
		this.markDirty();
	}

	async loadModels(provider: ProviderID): Promise<void> {
		this.modelsLoading = true;
		try {
			const response = await this.api.request<{
				models: Array<{ id: string; displayName: string }>;
			}>(`/v1/me/providers/${provider}/models`);
			this.modelOptions = response.models.map((m) => ({
				id: m.id,
				label: m.displayName || m.id
			}));
			if (this.primaryModel.length === 0 && this.modelOptions.length > 0) {
				this.primaryModel = this.modelOptions[0].id;
			}
		} catch {
			this.modelOptions = [];
		} finally {
			this.modelsLoading = false;
		}
	}

	private async persistCredentialIfPresent(): Promise<void> {
		const key = this.apiKeyInput.trim();
		const url = this.baseUrlInput.trim();
		if (this.primaryProvider === 'custom') {
			if (!url && !key) return;
			await this.api.request(`/v1/me/providers/${this.primaryProvider}`, {
				method: 'PUT',
				body: {
					kind: 'hostURL' as const,
					baseUrl: url || undefined,
					apiKey: key || undefined
				}
			});
			this.apiKeyInput = '';
			return;
		}
		if (this.primaryProvider === 'ollama') {
			if (!url) return;
			await this.api.request(`/v1/me/providers/${this.primaryProvider}`, {
				method: 'PUT',
				body: { kind: 'hostURL' as const, baseUrl: url }
			});
			return;
		}
		if (!key) return;
		await this.api.request(`/v1/me/providers/${this.primaryProvider}`, {
			method: 'PUT',
			body: { kind: 'apiKey' as const, apiKey: key }
		});
		this.apiKeyInput = '';
	}

	async testConnection(): Promise<void> {
		this.isTesting = true;
		this.testMessage = null;
		this.error = null;
		try {
			await this.persistCredentialIfPresent();
			const result = await this.api.request<{ verifiedAt: string; model?: string }>(
				`/v1/me/providers/${this.primaryProvider}/test`,
				{ method: 'POST' }
			);
			this.testMessage = result.model ? `Connected (${result.model}).` : 'Connection verified.';
		} catch (err) {
			this.testMessage = formatSettingsError(err, 'Connection test failed.');
		} finally {
			this.isTesting = false;
		}
	}

	async save(): Promise<boolean> {
		this.isSaving = true;
		this.error = null;
		try {
			if (this.mode === 'byok') {
				await this.persistCredentialIfPresent();
			}

			const body =
				this.mode === 'managed'
					? {
							mode: 'managed' as const,
							// Inert values required by the current v1 schema. The
							// backend ignores them and returns the effective route.
							primaryProvider: 'custom' as const,
							primaryModel: '',
							fallbackChain: []
						}
					: {
							mode: 'byok' as const,
							primaryProvider: this.primaryProvider,
							primaryModel: this.primaryModel,
							fallbackChain: this.fallbackChain.filter((row) => row.model.trim().length > 0)
						};

			const response = await this.api.request<LLMPreferencesGetResponse>('/v1/me/preferences/llm', {
				method: 'PUT',
				body
			});
			this.apply(response);
			bumpLlmConfigVersion();
			return true;
		} catch (err) {
			this.error = formatSettingsError(err, friendlyLoadError(err));
			return false;
		} finally {
			this.isSaving = false;
		}
	}

	private apply(response: LLMPreferencesGetResponse): void {
		this.snapshot = response;
		this.mode = response.mode ?? 'managed';
		this.primaryProvider = response.primaryProvider;
		// Under managed the server sends the brain label here, not a model id.
		// Held as the model it would be sent back as one on a switch to BYOK.
		this.primaryModel = response.mode === 'managed' ? '' : response.primaryModel;
		this.fallbackChain = [...response.fallbackChain];
		this.hasUnsavedChanges = false;
	}

	markDirty(): void {
		this.hasUnsavedChanges = true;
		this.testMessage = null;
	}
}

export function createLlmPreferencesViewModel(): LlmPreferencesViewModel {
	return new LlmPreferencesViewModel();
}
