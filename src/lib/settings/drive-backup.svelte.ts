/**
 * "Back up to Google Drive" — `/v1/me/backup/drive{,/connect,/run}`.
 *
 * `drive.file` is one more scope on the Google grant Calendar and Gmail use,
 * so connecting is their full-page redirect and lands on `returnTo` with
 * `status=ok|error`. Ours is tagged `google=drive`. The routes exist only
 * where the server has the feature on: a 404 means "do not show it".
 */

import { isAPIError } from '#lib/api/errors.js';
import { formatSettingsError } from '#lib/settings/errors.js';
import { GOOGLE_RETURN_TAG, withoutCalendarReturn } from '#lib/settings/google-calendar.js';
import { session } from '#lib/stores/session.svelte.js';
import type { components } from '#lib/types/generated/api.js';

export type DriveBackupStatus = components['schemas']['DriveBackupStatus'];
export type DriveBackupInterval = components['schemas']['DriveBackupIntervalDays'];
type SettingsRequest = components['schemas']['DriveBackupSettingsRequest'];
type RunResponse = components['schemas']['DriveBackupRunResponse'];
type ConnectStart = components['schemas']['CalendarConnectStartResponse'];

const PATH = '/v1/me/backup/drive';

export type DriveReturn = { ok: true } | { ok: false; message: string } | null;

/** `pageURL` minus any earlier result, tagged as a Drive return. */
export function driveReturnTo(pageURL: { readonly href: string; readonly origin: string }): string {
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- a local value, never rendered
	const back = new URL(withoutCalendarReturn(pageURL), pageURL.origin);
	back.searchParams.set(GOOGLE_RETURN_TAG, 'drive');
	return back.href;
}

/** The result of a Drive connect, or `null` when this load is not one. */
export function readDriveReturn(url: {
	readonly searchParams: Pick<URLSearchParams, 'get'>;
}): DriveReturn {
	if (url.searchParams.get(GOOGLE_RETURN_TAG) !== 'drive') return null;
	const status = url.searchParams.get('status');
	if (status === 'ok') return { ok: true };
	if (status !== 'error') return null;
	const reason = url.searchParams.get('reason') ?? '';
	const copy: Record<string, string> = {
		access_denied: 'You declined access in Google, so Google Drive was not connected.',
		session_not_found: 'That connect attempt expired. Try again.',
		exchange_failed: 'Google did not accept the sign-in. Try again.',
		missing_code: 'Google did not finish the sign-in. Try again.',
		account_mismatch:
			'Lumina uses one Google account. To back up to a different one, disconnect Google Drive first, and Calendar and Gmail too if they are connected.'
	};
	return { ok: false, message: copy[reason] ?? 'Google Drive could not be connected.' };
}

function hasStatus(error: unknown, statusCode: number): boolean {
	return isAPIError(error) && error.kind === 'httpError' && error.statusCode === statusCode;
}

function connectErrorMessage(error: unknown): string {
	if (hasStatus(error, 503)) return 'Google Drive backup is not available on this server yet.';
	if (hasStatus(error, 400)) return 'This address cannot receive the Google sign-in.';
	return formatSettingsError(error, 'Could not start the Google sign-in.');
}

export class DriveBackupViewModel {
	isLoading = $state(true);
	isWorking = $state(false);
	/** False once the server answered 404: it does not have the feature. */
	available = $state(true);
	error = $state<string | null>(null);
	status = $state<DriveBackupStatus | null>(null);

	/** The run we queued, as the `lastRunAt` from before it. */
	private queuedAfter = $state<{ lastRunAt?: string } | null>(null);
	/** A return from Google that no successful load has answered yet. */
	private returned: DriveReturn = null;

	/** Goes up with every change made here, so `watchRun` can tell its read is old. */
	private changes = 0;

	/** A run we queued has not reported back yet. `watchRun` waits for it. */
	get isRunPending(): boolean {
		if (!this.queuedAfter || !this.status?.connected) return false;
		return this.queuedAfter.lastRunAt === this.status.lastRunAt;
	}

	/** Google wants a new sign-in. `lastStatus` is old news while a run is pending. */
	get needsReconnect(): boolean {
		if (!this.status) return false;
		return (
			this.status.needsReauth || (this.status.lastStatus === 'needs_reauth' && !this.isRunPending)
		);
	}

	async load(): Promise<void> {
		this.isLoading = true;
		try {
			this.status = await session.api.request<DriveBackupStatus>(PATH);
			this.available = true;
			this.error = null;
		} catch (error) {
			if (hasStatus(error, 404)) {
				this.available = false;
				this.error = null;
			} else {
				this.error = formatSettingsError(error, 'Could not read your Google Drive backup.');
			}
		} finally {
			this.isLoading = false;
		}
	}

	/**
	 * Loads, then finishes a return from Google once: connecting is the opt-in,
	 * so it turns the schedule on and starts a backup. Returns what to tell the
	 * person, if anything. When the load fails the return waits for the next call.
	 */
	async open(returned: DriveReturn = null): Promise<string | null> {
		if (returned) this.returned = returned;
		await this.load();
		const result = this.returned;
		if (!result || !this.status || this.error) return null;
		this.returned = null;

		if (!result.ok) {
			this.error = result.message;
			return null;
		}
		if (!this.status.connected) {
			this.error =
				'Google did not grant Drive access. Connect again and tick the Google Drive box.';
			return null;
		}
		const hadBackup = Boolean(this.status.lastOkAt);
		if (!this.status.enabled && !(await this.setEnabled(true))) return null;
		const queued = await this.runNow();
		if (queued === null) return null;
		const done = hadBackup ? 'Google Drive reconnected.' : 'Google Drive connected.';
		// Not queued: one from the last hour covers it, and may have ended already.
		if (!queued) return done;
		return `${done} ${hadBackup ? 'A backup' : 'Your first backup'} is on its way.`;
	}

	setEnabled(on: boolean): Promise<boolean> {
		return this.save({ enabled: on, intervalDays: this.status?.intervalDays ?? 7 });
	}

	setInterval(days: DriveBackupInterval): Promise<boolean> {
		return this.save({ enabled: this.status?.enabled ?? false, intervalDays: days });
	}

	/** Google's consent URL, or `null` when `error` says why there is none. */
	connect(): Promise<string | null> {
		return this.work(async () => {
			const returnTo = encodeURIComponent(driveReturnTo(window.location));
			const response = await session.api.request<ConnectStart>(
				`${PATH}/connect?returnTo=${returnTo}`,
				{ method: 'POST' }
			);
			return response.authorizeURL;
		}, connectErrorMessage);
	}

	/**
	 * Whether a new run was queued: false when one from the last hour already
	 * covers it, `null` when `error` says why it could not start.
	 */
	runNow(): Promise<boolean | null> {
		return this.work(
			async () => {
				const response = await session.api.request<RunResponse>(`${PATH}/run`, { method: 'POST' });
				if (response.queued) this.queuedAfter = { lastRunAt: this.status?.lastRunAt };
				// The covering run may have ended since this page last looked.
				else await this.refresh();
				return response.queued;
			},
			async (error) => {
				if (!hasStatus(error, 409)) {
					return formatSettingsError(error, 'Could not start the backup.');
				}
				await this.refresh();
				return 'Reconnect Google Drive to back up.';
			}
		);
	}

	/**
	 * Reads the status until the run we queued reports back: every 3 s for the
	 * first minute, then every 30 s. Skips a hidden tab. Returns how to stop.
	 */
	watchRun(): () => void {
		let stopped = false;
		let timer: ReturnType<typeof setTimeout>;
		let ticks = 0;
		const next = () => {
			if (stopped || !this.isRunPending) return;
			timer = setTimeout(() => void tick(), ticks++ < 20 ? 3000 : 30_000);
		};
		const tick = async () => {
			if (document.visibilityState !== 'hidden' && !this.isWorking) {
				const before = this.changes;
				try {
					const status = await session.api.request<DriveBackupStatus>(PATH);
					if (!stopped && this.changes === before) this.status = status;
				} catch {
					// Nobody asked for this read; the next one may work.
				}
			}
			next();
		};
		next();
		return () => {
			stopped = true;
			clearTimeout(timer);
		};
	}

	async disconnect(): Promise<boolean> {
		const done = await this.work(
			async () => {
				await session.api.request<void>(PATH, { method: 'DELETE' });
				this.queuedAfter = null;
				await this.load();
				// A failed re-read must not leave "Connected" on screen.
				if (this.error) this.status = null;
				return true;
			},
			async (error) => {
				// The schedule may be off and the last run forgotten all the same.
				await this.refresh();
				return formatSettingsError(error, 'Could not disconnect Google Drive.');
			}
		);
		return done ?? false;
	}

	private async save(body: SettingsRequest): Promise<boolean> {
		const saved = await this.work(
			async () => {
				this.status = await session.api.request<DriveBackupStatus>(PATH, { method: 'PUT', body });
				return true;
			},
			(error) => formatSettingsError(error, 'Could not save the backup settings.')
		);
		return saved ?? false;
	}

	/** Re-reads the status behind another message; a failure keeps the old one. */
	private async refresh(): Promise<void> {
		try {
			this.status = await session.api.request<DriveBackupStatus>(PATH);
		} catch {
			// What the person asked for has its own answer already.
		}
	}

	private async work<T>(
		operation: () => Promise<T>,
		message: (error: unknown) => string | Promise<string>
	): Promise<T | null> {
		this.changes++;
		this.isWorking = true;
		this.error = null;
		try {
			return await operation();
		} catch (error) {
			this.error = await message(error);
			return null;
		} finally {
			this.isWorking = false;
		}
	}
}

export function createDriveBackupViewModel(): DriveBackupViewModel {
	return new DriveBackupViewModel();
}
