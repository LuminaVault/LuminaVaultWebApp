import { friendlyLoadError } from '#lib/dashboard/format.js';
import { isAPIError } from '#lib/api/errors.js';
import { formatSettingsError, readHttpErrorMessage } from '#lib/settings/errors.js';
import {
	describeHermesTestError,
	inspectHermesBaseURL,
	type HermesURLWarning
} from '#lib/settings/hermes-endpoint.js';
import type { HermesConfigGetResponse } from '#lib/settings/types.js';
import { session } from '#lib/stores/session.svelte.js';
import type { RequestOptions } from '#lib/api/client.js';

export type HermesAuthMode = 'none' | 'bearer' | 'basic';

export type HermesViewState =
	| { kind: 'loading' }
	| { kind: 'empty' }
	| { kind: 'configured'; config: HermesConfigGetResponse }
	| { kind: 'editing'; config: HermesConfigGetResponse | null };

export interface HermesConfigApi {
	request<T>(path: string, options?: RequestOptions): Promise<T>;
}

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

	constructor(private readonly api: HermesConfigApi = session.api) {}

	/// Advisory warnings about the URL being typed — the dashboard port, a
	/// tailnet address (managed SaaS cannot route it; self-host on the same
	/// tailnet can), or plain http.
	/// `baseUrlInput` is `$state`, so reading this in a template re-runs it.
	get urlWarnings(): HermesURLWarning[] {
		return inspectHermesBaseURL(this.baseUrlInput);
	}

	async load(): Promise<void> {
		this.viewState = { kind: 'loading' };
		this.error = null;
		try {
			const config = await this.api.request<HermesConfigGetResponse>('/v1/settings/hermes');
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
			const authHeader = this.buildAuthHeader();
			if (this.wouldDropExistingAuthHeader(authHeader)) {
				this.error =
					'Enter the Hermes authentication credentials again, or choose None to remove authentication.';
				return;
			}
			const body = {
				baseUrl: this.baseUrlInput.trim(),
				authHeader: this.authMode === 'none' ? '' : authHeader
			};
			const config = await this.api.request<HermesConfigGetResponse>('/v1/settings/hermes', {
				method: 'PUT',
				bodyEncoding: 'json',
				body
			});
			this.viewState = { kind: 'configured', config };
			this.testMessage = 'Saved. Run Test to verify reachability.';
		} catch (err) {
			this.error =
				describeHermesTestError(readHttpErrorMessage(err)) ??
				formatSettingsError(err, friendlyLoadError(err));
		} finally {
			this.isWorking = false;
		}
	}

	async test(): Promise<void> {
		this.isWorking = true;
		this.error = null;
		this.testMessage = null;
		try {
			const result = await this.api.request<{ verifiedAt: string }>('/v1/settings/hermes/test', {
				method: 'POST'
			});
			this.testMessage = `Verified ${new Intl.DateTimeFormat(undefined, {
				dateStyle: 'short',
				timeStyle: 'short'
			}).format(Date.parse(result.verifiedAt))}.`;
			await this.load();
		} catch (err) {
			this.error =
				describeHermesTestError(readHttpErrorMessage(err)) ??
				formatSettingsError(err, 'Hermes test failed.');
		} finally {
			this.isWorking = false;
		}
	}

	async disconnect(): Promise<void> {
		this.isWorking = true;
		this.error = null;
		try {
			await this.api.request<Record<string, never>>('/v1/settings/hermes', { method: 'DELETE' });
			this.viewState = { kind: 'empty' };
			this.testMessage = 'Disconnected — using managed Hermes.';
		} catch (err) {
			this.error = formatSettingsError(err, friendlyLoadError(err));
		} finally {
			this.isWorking = false;
		}
	}

	private wouldDropExistingAuthHeader(authHeader: string | undefined): boolean {
		const existing = this.viewState.kind === 'editing' ? this.viewState.config : null;
		return existing?.hasAuthHeader === true && this.authMode !== 'none' && authHeader === undefined;
	}
}

export function createHermesConfigViewModel(api?: HermesConfigApi): HermesConfigViewModel {
	return new HermesConfigViewModel(api);
}
