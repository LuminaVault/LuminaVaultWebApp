import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { redirectQuery } from '#lib/auth/return-to.js';
import { isAPIError } from '#lib/api/errors.js';
import { serverReason } from '#lib/api/structured-error.js';
import { friendlyLoadError } from '#lib/dashboard/format.js';
import { session } from '#lib/stores/session.svelte.js';

/** `GET /v1/oauth/requests/{id}`: an app waiting for an answer. */
export interface OAuthRequestDTO {
	id: string;
	/** The app names itself, so `redirectHost` is what to trust. */
	clientName: string;
	redirectHost: string;
	expiresAt: string;
	/** Empty when the connected-apps feature is off for this server. */
	connectedApps: { id: string; name: string }[];
}

/** Why a request cannot be answered here, in words a person can act on. */
export interface OAuthRequestProblem {
	title: string;
	detail: string;
}

const PROBLEMS: Record<string, OAuthRequestProblem> = {
	oauth_request_expired: {
		title: 'Request expired',
		detail: 'This request is no longer open. Start again from the app you were connecting.'
	},
	oauth_request_wrong_browser: {
		title: 'Started in another browser',
		detail:
			'Open this page in the browser where you started connecting the app, or start again from the app in this one.'
	},
	oauth_request_wrong_account: {
		title: 'Started by another account',
		detail:
			'This request was opened by a different LuminaVault account. Start again from the app to connect it to yours.'
	}
};

export function oauthRequestProblem(error: unknown): OAuthRequestProblem | null {
	if (!isAPIError(error) || error.kind !== 'httpError') return null;
	return PROBLEMS[serverReason(error.data) ?? ''] ?? null;
}

// Lower case only, as the server writes it: the cookie's path is case sensitive.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The longest key name the server takes. */
export const MAX_CONNECTION_NAME = 60;

export class OAuthConsentViewModel {
	request = $state<OAuthRequestDTO | null>(null);
	/** Set when there is nothing left to answer. */
	problem = $state<OAuthRequestProblem | null>(null);
	/** A failure worth trying again. */
	error = $state<string | null>(null);
	isWorking = $state(false);

	name = $state('');
	allowWrites = $state(false);
	allowPersonalData = $state(false);
	connectedApps = $state<Record<string, boolean>>({});

	/**
	 * @param id the `request` the page was opened with. It is used as given: the
	 * cookie that ties the request to this browser is scoped to that exact path.
	 */
	constructor(
		private readonly id: string | null,
		private readonly leave: (url: string) => void = (url) => window.location.assign(url)
	) {}

	async load(): Promise<void> {
		this.error = null;
		this.isWorking = false;
		if (!this.id || !UUID.test(this.id)) {
			this.problem = PROBLEMS.oauth_request_expired;
			return;
		}
		try {
			this.request = await this.call<OAuthRequestDTO>('');
		} catch (err) {
			this.fail(err);
		}
	}

	approve(): Promise<void> {
		return this.answer('/approve', {
			name: this.name.trim() || undefined,
			access: this.allowWrites ? 'read_write' : 'read',
			allowPersonalData: this.allowPersonalData,
			connectedAppGrants: Object.keys(this.connectedApps).filter((id) => this.connectedApps[id])
		});
	}

	deny(): Promise<void> {
		return this.answer('/deny');
	}

	private async answer(action: '/approve' | '/deny', body?: object): Promise<void> {
		this.isWorking = true;
		this.error = null;
		try {
			const { redirectTo } = await this.call<{ redirectTo: string }>(action, body);
			// Stays busy: the browser is on its way back to the app.
			this.leave(redirectTo);
		} catch (err) {
			this.fail(err);
			this.isWorking = false;
		}
	}

	private call<T>(action: string, body?: object): Promise<T> {
		return session.api.request<T>(`/v1/oauth/requests/${this.id}${action}`, {
			method: action === '' ? 'GET' : 'POST',
			body,
			credentials: 'include'
		});
	}

	private fail(err: unknown): void {
		this.problem = oauthRequestProblem(err);
		if (this.problem) return;
		if (isAPIError(err) && err.kind === 'unauthorized') {
			void goto(resolve(`login${redirectQuery(`/oauth/consent?request=${this.id}`)}`));
			return;
		}
		this.error =
			isAPIError(err) && err.kind === 'rateLimited'
				? 'Too many tries. Wait a minute and try again.'
				: friendlyLoadError(err);
	}
}
