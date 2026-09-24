import {
	createHermesVault,
	dashboardBlocked,
	describeHermesMirrorError,
	getMirrorStatus,
	HERMES_DASHBOARD_FIX_HINT,
	hermesMirrorErrorCode,
	importHermesSessions,
	importHermesVault,
	installCompileJob,
	syncMirror,
	type HermesDashboardCapabilities,
	type HermesMirrorApi,
	type HermesMirrorStatus
} from '#lib/api/hermes-mirror.js';
import { friendlyLoadError } from '#lib/dashboard/format.js';
import { session } from '#lib/stores/session.svelte.js';
import {
	telemetry,
	type TelemetryEvent,
	type TelemetryProperties
} from '#lib/telemetry/posthog.js';

export type HermesMirrorViewState =
	| { kind: 'loading' }
	/** No Hermes of the user's own is linked; the card has nothing to mirror. */
	| { kind: 'unlinked' }
	| { kind: 'error'; message: string }
	| { kind: 'ready'; status: HermesMirrorStatus };

export type HermesMirrorAction =
	| 'sync'
	| 'importVault'
	| 'createVault'
	| 'importSessions'
	| 'installCompile';

export interface HermesMirrorNotice {
	tone: 'success' | 'error';
	message: string;
}

/** What is wrong with the dashboard link, in the user's terms. */
export interface HermesDashboardIssue {
	title: string;
	hint: string;
}

export interface HermesMirrorAnalytics {
	capture(event: TelemetryEvent, properties?: TelemetryProperties): void;
}

export function describeDashboardIssue(
	dashboard: HermesDashboardCapabilities | undefined
): HermesDashboardIssue | null {
	if (!dashboard || !dashboardBlocked(dashboard)) return null;
	switch (dashboard.authMode) {
		case 'oauth_only':
			return {
				title: 'Your Hermes dashboard is behind its sign-in page.',
				hint: `LuminaVault can read skills through the API server but cannot write, schedule jobs or read files. ${HERMES_DASHBOARD_FIX_HINT}`
			};
		case 'unauthorized':
			return {
				title: 'Hermes rejected the dashboard token.',
				hint: 'Update the token under Connected Hermes, then test the connection again.'
			};
		case 'unreachable':
			return {
				title: 'Your Hermes dashboard did not answer.',
				hint: `Check that Hermes is running and that the LuminaVault server can reach it. ${HERMES_DASHBOARD_FIX_HINT}`
			};
		case 'bearer':
			return {
				title: 'Your Hermes dashboard did not answer.',
				hint: 'The token is accepted, but the last probe got no reply. Check that Hermes is running, then sync again.'
			};
	}
}

export class HermesMirrorViewModel {
	viewState = $state<HermesMirrorViewState>({ kind: 'loading' });
	busy = $state<HermesMirrorAction | null>(null);
	notice = $state<HermesMirrorNotice | null>(null);
	vaultPathInput = $state('');

	constructor(
		private readonly api: HermesMirrorApi = session.api,
		private readonly analytics: HermesMirrorAnalytics = telemetry
	) {}

	get status(): HermesMirrorStatus | null {
		return this.viewState.kind === 'ready' ? this.viewState.status : null;
	}

	get isBusy(): boolean {
		return this.busy !== null;
	}

	get dashboardIssue(): HermesDashboardIssue | null {
		return describeDashboardIssue(this.status?.dashboard);
	}

	/** Actions that write to Hermes need a dashboard that takes the token. */
	get canWrite(): boolean {
		const status = this.status;
		if (!status || status.transport === 'none') return false;
		return !dashboardBlocked(status.dashboard);
	}

	get hasCompileJob(): boolean {
		return Boolean(this.status?.compileJobID);
	}

	async load(): Promise<void> {
		this.viewState = { kind: 'loading' };
		try {
			const status = await getMirrorStatus(this.api);
			this.viewState =
				status.transport === 'none' ? { kind: 'unlinked' } : { kind: 'ready', status };
		} catch (err) {
			if (hermesMirrorErrorCode(err) === 'hermes_mirror_not_configured') {
				this.viewState = { kind: 'unlinked' };
				return;
			}
			this.viewState = {
				kind: 'error',
				message: describeHermesMirrorError(err, friendlyLoadError(err))
			};
		}
	}

	async sync(): Promise<void> {
		await this.run('sync', 'Sync failed.', async () => {
			const status = await syncMirror(this.api);
			this.viewState = { kind: 'ready', status };
			this.analytics.capture('web_mirror_sync', {
				status: status.lastStatus,
				skills: status.skillsCount,
				jobs: status.jobsCount,
				vaultFiles: status.vaultFilesCount
			});
			if (status.lastStatus === 'ok') {
				return {
					tone: 'success',
					message: `Synced — ${plural(status.skillsCount, 'skill')}, ${plural(status.jobsCount, 'job')}, ${plural(status.vaultFilesCount, 'vault file')}.`
				};
			}
			return {
				tone: 'error',
				message: `Sync finished with problems${status.lastError ? `: ${status.lastError}` : '.'}`
			};
		});
	}

	async importVault(): Promise<void> {
		await this.run('importVault', 'Vault import failed.', async () => {
			const result = await importHermesVault(this.api, this.vaultPathInput);
			this.analytics.capture('web_mirror_vault_import', {
				imported: result.imported,
				failed: result.failed,
				truncated: result.truncated
			});
			await this.reloadQuietly();
			const parts = [`Imported ${result.imported} of ${plural(result.scanned, 'file')}`];
			if (result.failed > 0) parts.push(`${result.failed} failed`);
			let message = `${parts.join(', ')} from ${result.vaultPath}.`;
			if (result.truncated) message += ' More remain — run Import vault again to continue.';
			return { tone: result.failed > 0 ? 'error' : 'success', message };
		});
	}

	async createVault(): Promise<void> {
		await this.run('createVault', 'Could not create the vault on your Hermes.', async () => {
			const result = await createHermesVault(this.api);
			this.analytics.capture('web_mirror_vault_create', {
				alreadyExisted: result.alreadyExisted,
				installedSkills: result.installedSkills.length
			});
			await this.reloadQuietly();
			if (result.alreadyExisted) {
				return { tone: 'success', message: `A vault already exists at ${result.vaultPath}.` };
			}
			return {
				tone: 'success',
				message: `Created a vault at ${result.vaultPath} and installed ${plural(result.installedSkills.length, 'skill')}.`
			};
		});
	}

	async importSessions(): Promise<void> {
		await this.run('importSessions', 'Session import failed.', async () => {
			const result = await importHermesSessions(this.api);
			this.analytics.capture('web_mirror_sessions_import', {
				imported: result.sessionsImported,
				skipped: result.sessionsSkipped,
				truncated: result.truncated
			});
			await this.reloadQuietly();
			let message = `Imported ${plural(result.sessionsImported, 'session')} as ${plural(result.filesWritten, 'file')}`;
			if (result.sessionsSkipped > 0) message += `, skipped ${result.sessionsSkipped}`;
			message += result.compileTriggered ? '. Compile started.' : '.';
			if (result.truncated) message += ' More remain — run Import past sessions again.';
			return { tone: 'success', message };
		});
	}

	async installCompile(): Promise<void> {
		await this.run('installCompile', 'Could not install the nightly compile.', async () => {
			const result = await installCompileJob(this.api);
			this.analytics.capture('web_mirror_compile_installed', {
				created: result.created,
				schedule: result.schedule
			});
			await this.reloadQuietly();
			return {
				tone: 'success',
				message: result.created
					? `Nightly compile installed on your Hermes (${result.schedule}).`
					: `Nightly compile is already installed (${result.schedule}).`
			};
		});
	}

	private async run(
		action: HermesMirrorAction,
		fallback: string,
		body: () => Promise<HermesMirrorNotice>
	): Promise<void> {
		if (this.busy) return;
		this.busy = action;
		this.notice = null;
		try {
			this.notice = await body();
		} catch (err) {
			this.notice = { tone: 'error', message: describeHermesMirrorError(err, fallback) };
		} finally {
			this.busy = null;
		}
	}

	/** Refreshes the counts after an action without flashing the loading state. */
	private async reloadQuietly(): Promise<void> {
		try {
			const status = await getMirrorStatus(this.api);
			this.viewState = { kind: 'ready', status };
		} catch {
			// The action itself succeeded; stale counts are better than an error.
		}
	}
}

function plural(count: number, noun: string): string {
	return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export function createHermesMirrorViewModel(
	api?: HermesMirrorApi,
	analytics?: HermesMirrorAnalytics
): HermesMirrorViewModel {
	return new HermesMirrorViewModel(api, analytics);
}
