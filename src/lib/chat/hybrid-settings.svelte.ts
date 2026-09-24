import { EncryptedLocalStore } from '#lib/chat/encrypted-local-store.js';
import {
	localEndpointAvailable,
	type HybridExecutionProfile,
	type LocalEndpointConfiguration,
	type LocalEndpointKind
} from '#lib/chat/hybrid-execution.js';
import { session } from '#lib/stores/session.svelte.js';
import { SvelteURL } from 'svelte/reactivity';

interface HybridPreferences {
	profile: HybridExecutionProfile;
	localFallbackEnabled: boolean;
	cloudFallbackEnabled: boolean;
	syncLocalConversations: boolean;
}

export class HybridSettingsViewModel {
	profile = $state<HybridExecutionProfile>('balanced');
	localFallbackEnabled = $state(true);
	cloudFallbackEnabled = $state(true);
	syncLocalConversations = $state(true);
	kind = $state<LocalEndpointKind>('ollama');
	baseUrl = $state('http://127.0.0.1:11434');
	model = $state('qwen3:0.6b');
	apiKey = $state('');
	isLoading = $state(false);
	isSaving = $state(false);
	isTesting = $state(false);
	status = $state<string | null>(null);
	error = $state<string | null>(null);

	private readonly store = typeof indexedDB === 'undefined' ? null : new EncryptedLocalStore();

	get endpoint(): LocalEndpointConfiguration | null {
		try {
			const url = new SvelteURL(this.baseUrl);
			if (
				!['http:', 'https:'].includes(url.protocol) ||
				url.username ||
				url.password ||
				!this.model.trim()
			) {
				return null;
			}
			return {
				kind: this.kind,
				baseUrl: url.toString(),
				model: this.model.trim(),
				apiKey: this.apiKey.trim() || undefined
			};
		} catch {
			return null;
		}
	}

	async load(): Promise<void> {
		this.isLoading = true;
		this.error = null;
		try {
			const local = await this.store?.get<{
				profile: HybridExecutionProfile;
				endpoint: LocalEndpointConfiguration | null;
				localFallbackEnabled?: boolean;
				cloudFallbackEnabled?: boolean;
				syncLocalConversations?: boolean;
			}>('hybrid-configuration');
			if (local) {
				this.profile = local.profile;
				this.localFallbackEnabled = local.localFallbackEnabled ?? true;
				this.cloudFallbackEnabled = local.cloudFallbackEnabled ?? true;
				this.syncLocalConversations = local.syncLocalConversations ?? true;
				if (local.endpoint) {
					this.kind = local.endpoint.kind;
					this.baseUrl = local.endpoint.baseUrl;
					this.model = local.endpoint.model;
					this.apiKey = local.endpoint.apiKey ?? '';
				}
			}
			const preferences = await session.api.request<HybridPreferences>(
				'/v1/me/preferences/hybrid-execution'
			);
			this.profile = preferences.profile;
			this.localFallbackEnabled = preferences.localFallbackEnabled;
			this.cloudFallbackEnabled = preferences.cloudFallbackEnabled;
			this.syncLocalConversations = preferences.syncLocalConversations;
		} catch {
			// Hybrid preferences may be feature-gated or unavailable offline; device settings remain usable.
		} finally {
			this.isLoading = false;
		}
	}

	async test(): Promise<void> {
		const endpoint = this.endpoint;
		if (!endpoint) {
			this.status = 'Enter a valid endpoint URL and model.';
			return;
		}
		this.isTesting = true;
		this.status = null;
		const available = await localEndpointAvailable(endpoint);
		this.status = available
			? `Connected to ${endpoint.model}.`
			: 'Could not reach the local model. Check CORS, mixed-content policy, and that the server is running.';
		this.isTesting = false;
	}

	async save(): Promise<boolean> {
		const endpoint = this.endpoint;
		if (!endpoint) {
			this.error = 'Enter a valid endpoint URL and model.';
			return false;
		}
		this.isSaving = true;
		this.error = null;
		try {
			await this.store?.put('hybrid-configuration', {
				profile: this.profile,
				endpoint,
				localFallbackEnabled: this.localFallbackEnabled,
				cloudFallbackEnabled: this.cloudFallbackEnabled,
				syncLocalConversations: this.syncLocalConversations
			});
			await session.api.request('/v1/me/preferences/hybrid-execution', {
				method: 'PUT',
				body: {
					profile: this.profile,
					localFallbackEnabled: this.localFallbackEnabled,
					cloudFallbackEnabled: this.cloudFallbackEnabled,
					syncLocalConversations: this.syncLocalConversations
				}
			});
			return true;
		} catch {
			// Saving locally is sufficient for offline/private use; server policy will retry on the next save.
			this.status = 'Saved on this device. Cross-device profile sync is currently unavailable.';
			return true;
		} finally {
			this.isSaving = false;
		}
	}
}
