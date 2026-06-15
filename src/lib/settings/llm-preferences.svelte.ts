import { bumpLlmConfigVersion } from '$lib/chat/llm-config-version';
import { friendlyLoadError } from '$lib/dashboard/format';
import { formatSettingsError } from '$lib/settings/errors';
import {
	MANAGED_DEFAULT_MODEL,
	MANAGED_DEFAULT_PROVIDER,
	type LLMBrainMode,
	type LLMPreferencesGetResponse,
	type ModelRouteDTO,
	type ProviderID
} from '$lib/settings/types';
import { session } from '$lib/stores/session.svelte';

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
	hasUnsavedChanges = $state(false);

	modelOptions = $state<{ id: string; label: string }[]>([]);

	private snapshot: LLMPreferencesGetResponse | null = null;

	get canSave(): boolean {
		if (!this.hasUnsavedChanges || this.isSaving) return false;
		if (this.mode === 'managed') return true;
		return this.primaryModel.trim().length > 0;
	}

	get poweringLabel(): string {
		if (this.mode === 'managed') {
			return `LuminaVault managed · ${MANAGED_DEFAULT_PROVIDER} / ${MANAGED_DEFAULT_MODEL}`;
		}
		return `BYOK · ${this.primaryProvider} / ${this.primaryModel || '—'}`;
	}

	async load(): Promise<void> {
		this.isLoading = true;
		this.error = null;
		try {
			const response = await session.api.request<LLMPreferencesGetResponse>('/v1/me/preferences/llm');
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
	}

	setProvider(next: ProviderID): void {
		this.primaryProvider = next;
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
			const response = await session.api.request<{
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

	async testConnection(): Promise<void> {
		this.isTesting = true;
		this.testMessage = null;
		this.error = null;
		try {
			const trimmed = this.apiKeyInput.trim();
			if (trimmed) {
				const kind = this.primaryProvider === 'ollama' ? 'hostURL' : 'apiKey';
				await session.api.request(`/v1/me/providers/${this.primaryProvider}`, {
					method: 'PUT',
					body: {
						kind,
						apiKey: kind === 'apiKey' ? trimmed : undefined,
						baseUrl: kind === 'hostURL' ? trimmed : undefined
					}
				});
				this.apiKeyInput = '';
			}
			const result = await session.api.request<{ verifiedAt: string; model?: string }>(
				`/v1/me/providers/${this.primaryProvider}/test`,
				{ method: 'POST' }
			);
			this.testMessage = result.model
				? `Connected (${result.model}).`
				: 'Connection verified.';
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
				const trimmed = this.apiKeyInput.trim();
				if (trimmed) {
					const kind = this.primaryProvider === 'ollama' ? 'hostURL' : 'apiKey';
					await session.api.request(`/v1/me/providers/${this.primaryProvider}`, {
						method: 'PUT',
						body: {
							kind,
							apiKey: kind === 'apiKey' ? trimmed : undefined,
							baseUrl: kind === 'hostURL' ? trimmed : undefined
						}
					});
					this.apiKeyInput = '';
				}
			}

			const body =
				this.mode === 'managed'
					? {
							mode: 'managed' as const,
							primaryProvider: MANAGED_DEFAULT_PROVIDER,
							primaryModel: MANAGED_DEFAULT_MODEL,
							fallbackChain: []
						}
					: {
							mode: 'byok' as const,
							primaryProvider: this.primaryProvider,
							primaryModel: this.primaryModel,
							fallbackChain: this.fallbackChain.filter((row) => row.model.trim().length > 0)
						};

			const response = await session.api.request<LLMPreferencesGetResponse>(
				'/v1/me/preferences/llm',
				{ method: 'PUT', body }
			);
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
		this.primaryModel = response.primaryModel;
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
