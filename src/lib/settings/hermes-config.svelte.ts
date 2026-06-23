import { friendlyLoadError } from '$lib/dashboard/format';
import { isAPIError } from '$lib/api/errors';
import { formatSettingsError } from '$lib/settings/errors';
import type { HermesConfigGetResponse } from '$lib/settings/types';
import { session } from '$lib/stores/session.svelte';

export type HermesAuthMode = 'none' | 'bearer' | 'basic';

export type HermesViewState =
	| { kind: 'loading' }
	| { kind: 'empty' }
	| { kind: 'configured'; config: HermesConfigGetResponse }
	| { kind: 'editing'; config: HermesConfigGetResponse | null };

export class HermesConfigViewModel {
	viewState = $state<HermesViewState>({ kind: 'loading' });
	isWorking = $state(false);
	error = $state<string | null>(null);
	testMessage = $state<string | null>(null);

	baseUrlInput = $state('');
	authMode = $state<HermesAuthMode>('none');
	bearerToken = $state('');
	basicUsername = $state('');
	basicPassword = $state('');

	async load(): Promise<void> {
		this.viewState = { kind: 'loading' };
		this.error = null;
		try {
			const config = await session.api.request<HermesConfigGetResponse>('/v1/settings/hermes');
			this.viewState = { kind: 'configured', config };
		} catch (err) {
			if (isAPIError(err) && err.kind === 'httpError' && err.statusCode === 404) {
				this.viewState = { kind: 'empty' };
				return;
			}
			this.error = friendlyLoadError(err);
			this.viewState = { kind: 'empty' };
		}
	}

	startEditing(existing: HermesConfigGetResponse | null): void {
		this.baseUrlInput = existing?.baseUrl ?? '';
		this.authMode = existing?.hasAuthHeader ? 'bearer' : 'none';
		this.bearerToken = '';
		this.basicUsername = '';
		this.basicPassword = '';
		this.viewState = { kind: 'editing', config: existing };
		this.error = null;
		this.testMessage = null;
	}

	cancelEditing(config: HermesConfigGetResponse | null): void {
		if (config) this.viewState = { kind: 'configured', config };
		else this.viewState = { kind: 'empty' };
	}

	buildAuthHeader(): string | undefined {
		switch (this.authMode) {
			case 'none':
				return undefined;
			case 'bearer': {
				const token = this.bearerToken.trim();
				if (!token) return undefined;
				return token.startsWith('Bearer ') ? token : `Bearer ${token}`;
			}
			case 'basic': {
				const user = this.basicUsername.trim();
				const pass = this.basicPassword;
				if (!user && !pass) return undefined;
				const encoded = btoa(`${user}:${pass}`);
				return `Basic ${encoded}`;
			}
		}
	}

	async save(): Promise<void> {
		this.isWorking = true;
		this.error = null;
		try {
			const body = {
				baseUrl: this.baseUrlInput.trim(),
				authHeader: this.buildAuthHeader()
			};
			const config = await session.api.request<HermesConfigGetResponse>('/v1/settings/hermes', {
				method: 'PUT',
				bodyEncoding: 'json',
				body
			});
			this.viewState = { kind: 'configured', config };
			this.testMessage = 'Saved. Run Test to verify reachability.';
		} catch (err) {
			this.error = formatSettingsError(err, friendlyLoadError(err));
		} finally {
			this.isWorking = false;
		}
	}

	async test(): Promise<void> {
		this.isWorking = true;
		this.error = null;
		this.testMessage = null;
		try {
			const result = await session.api.request<{ verifiedAt: string }>('/v1/settings/hermes/test', {
				method: 'POST'
			});
			this.testMessage = `Verified ${new Date(result.verifiedAt).toLocaleString()}.`;
			await this.load();
		} catch (err) {
			this.error = formatSettingsError(err, 'Hermes test failed.');
		} finally {
			this.isWorking = false;
		}
	}

	async disconnect(): Promise<void> {
		this.isWorking = true;
		this.error = null;
		try {
			await session.api.request<Record<string, never>>('/v1/settings/hermes', { method: 'DELETE' });
			this.viewState = { kind: 'empty' };
			this.testMessage = 'Disconnected — using managed Hermes.';
		} catch (err) {
			this.error = formatSettingsError(err, friendlyLoadError(err));
		} finally {
			this.isWorking = false;
		}
	}
}

export function createHermesConfigViewModel(): HermesConfigViewModel {
	return new HermesConfigViewModel();
}
