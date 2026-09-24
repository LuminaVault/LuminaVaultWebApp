/**
 * The view model behind the "link your Hermes dashboard" form.
 *
 * It owns exactly one write — `PUT /v1/me/hermes/cron/config` — and the state
 * around it. Two invariants matter more than anything else here:
 *
 *  - **The token never leaves this object except in the request body.** It is
 *    cleared the moment the request settles, is not echoed into the outcome,
 *    the analytics payload, `localStorage` or the console, and there is no
 *    getter that returns it. `hasSavedCredentials` is how the UI says "saved"
 *    without saying what.
 *  - **A save is a probe.** `outcome` is what the server proved about the
 *    dashboard, not whether the row was written — the row is written either
 *    way. `linkedUrl` is what the user typed, kept only so the card can show
 *    which host was linked.
 */

import {
	checkDashboardUrl,
	describeDashboardLinkFailure,
	describeDashboardLinkSuccess,
	inspectDashboardUrl,
	linkHermesDashboard,
	type HermesDashboardApi,
	type HermesDashboardLinkOutcome,
	type HermesDashboardUrlWarning
} from '#lib/api/hermes-dashboard.js';
import { session } from '#lib/stores/session.svelte.js';
import {
	telemetry,
	type TelemetryEvent,
	type TelemetryProperties
} from '#lib/telemetry/posthog.js';

export interface HermesDashboardAnalytics {
	capture(event: TelemetryEvent, properties?: TelemetryProperties): void;
}

export class HermesDashboardViewModel {
	/** Bound to the URL field. Safe to render — it is not a secret. */
	urlInput = $state('');
	/**
	 * Bound to the token field. Write-only by construction: emptied on every
	 * settled request, and never read by anything but `save()`.
	 */
	tokenInput = $state('');

	saving = $state(false);
	/** What the last save proved about the dashboard, or `null` before one. */
	outcome = $state<HermesDashboardLinkOutcome | null>(null);
	/** Client-side rejection of the URL field; blocks the request entirely. */
	urlError = $state<string | null>(null);
	/** Host of the last URL that was accepted for storage. */
	linkedUrl = $state<string | null>(null);

	constructor(
		private readonly api: HermesDashboardApi = session.api,
		private readonly analytics: HermesDashboardAnalytics = telemetry
	) {}

	/** Advisory notes about the URL as it is typed; never blocks a save. */
	get urlWarnings(): HermesDashboardUrlWarning[] {
		return inspectDashboardUrl(this.urlInput);
	}

	/**
	 * True once a token has been stored in this session. Says *that* there is
	 * one, never what it is — the server has no read endpoint for it either,
	 * so this is the only "saved" signal that exists.
	 */
	get hasSavedCredentials(): boolean {
		return this.linkedUrl !== null;
	}

	get canSubmit(): boolean {
		return !this.saving && this.urlInput.trim().length > 0 && this.tokenInput.length > 0;
	}

	/** Editing after a result clears it, so stale copy never reads as current. */
	dismissOutcome(): void {
		this.outcome = null;
	}

	async save(): Promise<void> {
		if (this.saving) return;

		const check = checkDashboardUrl(this.urlInput);
		if (!check.ok) {
			this.urlError = check.message;
			this.outcome = null;
			return;
		}
		if (this.tokenInput.length === 0) {
			this.outcome = {
				tone: 'error',
				mode: 'unauthorized',
				title: 'Enter the dashboard token.',
				hint: 'LuminaVault sends it as a bearer on every dashboard call. It is stored sealed and never shown again.',
				code: null
			};
			return;
		}

		this.urlError = null;
		this.outcome = null;
		this.saving = true;

		// Held in a local, not on `this`, so the field can be cleared in
		// `finally` regardless of how the request ends.
		const token = this.tokenInput;
		try {
			const response = await linkHermesDashboard(this.api, check.url, token);
			this.linkedUrl = check.url;
			this.outcome = describeDashboardLinkSuccess(response);
		} catch (err) {
			// The server stores the pair before it probes, so a probe failure
			// still means these credentials are what LuminaVault will use.
			this.linkedUrl = check.url;
			this.outcome = describeDashboardLinkFailure(err);
		} finally {
			this.tokenInput = '';
			this.saving = false;
			if (this.outcome) {
				// Only the outcome shape travels — no URL, no token, no host.
				this.analytics.capture('web_hermes_dashboard_linked', {
					mode: this.outcome.mode,
					ok: this.outcome.tone === 'success'
				});
			}
		}
	}
}

export function createHermesDashboardViewModel(
	api?: HermesDashboardApi,
	analytics?: HermesDashboardAnalytics
): HermesDashboardViewModel {
	return new HermesDashboardViewModel(api, analytics);
}
