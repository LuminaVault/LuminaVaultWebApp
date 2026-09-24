import { friendlyLoadError } from '#lib/dashboard/format.js';
import { formatSettingsError } from '#lib/settings/errors.js';
import type { HermesGatewayCatalogEntry } from '#lib/settings/types.js';
import { session } from '#lib/stores/session.svelte.js';

export class GatewaysListViewModel {
	items = $state<HermesGatewayCatalogEntry[]>([]);
	isLoading = $state(true);
	error = $state<string | null>(null);

	get summary() {
		const verified = this.items.filter((i) => i.status === 'verified').length;
		const configured = this.items.filter((i) => i.status === 'configured').length;
		const errored = this.items.filter((i) => i.status === 'error').length;
		const off = this.items.filter((i) => i.status === 'not_configured').length;
		return { verified, configured, errored, off };
	}

	async load(): Promise<void> {
		this.isLoading = true;
		this.error = null;
		try {
			const response = await session.api.request<{ items: HermesGatewayCatalogEntry[] }>(
				'/v1/me/hermes-gateways'
			);
			this.items = response.items;
		} catch (err) {
			this.error = friendlyLoadError(err);
		} finally {
			this.isLoading = false;
		}
	}
}

export class GatewayDetailViewModel {
	entry = $state<HermesGatewayCatalogEntry | null>(null);
	values = $state<Record<string, string>>({});
	isLoading = $state(true);
	isSaving = $state(false);
	isTesting = $state(false);
	isDeleting = $state(false);
	error = $state<string | null>(null);
	statusMessage = $state<string | null>(null);

	constructor(public readonly gatewayId: string) {}

	async load(): Promise<void> {
		this.isLoading = true;
		this.error = null;
		try {
			const entry = await session.api.request<HermesGatewayCatalogEntry>(
				`/v1/me/hermes-gateways/${this.gatewayId}`
			);
			this.entry = entry;
			this.values = Object.fromEntries(entry.requiredFields.map((f) => [f.key, '']));
		} catch (err) {
			this.error = friendlyLoadError(err);
		} finally {
			this.isLoading = false;
		}
	}

	setField(key: string, value: string): void {
		this.values = { ...this.values, [key]: value };
	}

	async save(): Promise<boolean> {
		if (!this.entry) return false;
		this.isSaving = true;
		this.error = null;
		this.statusMessage = null;
		try {
			const entry = await session.api.request<HermesGatewayCatalogEntry>(
				`/v1/me/hermes-gateways/${this.gatewayId}`,
				{ method: 'PUT', body: { config: this.values } }
			);
			this.entry = entry;
			this.statusMessage = 'Gateway saved.';
			return true;
		} catch (err) {
			this.error = formatSettingsError(err, friendlyLoadError(err));
			return false;
		} finally {
			this.isSaving = false;
		}
	}

	async test(): Promise<void> {
		this.isTesting = true;
		this.error = null;
		this.statusMessage = null;
		try {
			const result = await session.api.request<{
				ok: boolean;
				errorMessage?: string;
			}>(`/v1/me/hermes-gateways/${this.gatewayId}/test`, { method: 'POST' });
			if (result.ok) {
				this.statusMessage = 'Hermes health check passed.';
				await this.load();
			} else {
				this.statusMessage = result.errorMessage ?? 'Test failed.';
			}
		} catch (err) {
			this.error = formatSettingsError(err, 'Gateway test failed.');
		} finally {
			this.isTesting = false;
		}
	}

	async disconnect(): Promise<void> {
		this.isDeleting = true;
		this.error = null;
		try {
			await session.api.request<Record<string, never>>(`/v1/me/hermes-gateways/${this.gatewayId}`, {
				method: 'DELETE'
			});
			await this.load();
			this.statusMessage = 'Gateway disconnected.';
		} catch (err) {
			this.error = formatSettingsError(err, friendlyLoadError(err));
		} finally {
			this.isDeleting = false;
		}
	}
}

export function createGatewaysListViewModel(): GatewaysListViewModel {
	return new GatewaysListViewModel();
}

export function createGatewayDetailViewModel(id: string): GatewayDetailViewModel {
	return new GatewayDetailViewModel(id);
}
