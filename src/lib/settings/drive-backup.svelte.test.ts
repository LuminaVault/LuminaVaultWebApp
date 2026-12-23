import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestOptions } from '#lib/api/client.js';
import { APIError } from '#lib/api/errors.js';

const { request } = vi.hoisted(() => ({
	request: vi.fn<(path: string, options?: RequestOptions) => Promise<unknown>>()
}));
vi.mock('#lib/stores/session.svelte.js', () => ({ session: { api: { request } } }));

import {
	createDriveBackupViewModel,
	driveReturnTo,
	readDriveReturn,
	type DriveBackupStatus
} from './drive-backup.svelte';

const PATH = '/v1/me/backup/drive';
const RAN = '2026-12-20T08:00:00Z';

const off: DriveBackupStatus = {
	enabled: false,
	intervalDays: 7,
	connected: false,
	needsReauth: false
};
const connected: DriveBackupStatus = { ...off, connected: true };
const on: DriveBackupStatus = { ...connected, enabled: true };

function httpError(statusCode: number, message?: string) {
	const body = message ? JSON.stringify({ error: { message } }) : '';
	return APIError.httpError(statusCode, new TextEncoder().encode(body));
}

/** A promise this test settles by hand, so it can inspect mid-flight state. */
function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((res) => {
		resolve = res;
	});
	return { promise, resolve };
}

/** A view model that has loaded `status`, with the load call forgotten. */
async function loaded(status: DriveBackupStatus) {
	request.mockResolvedValueOnce(status);
	const vm = createDriveBackupViewModel();
	await vm.load();
	request.mockClear();
	return vm;
}

beforeEach(() => {
	request.mockReset();
});

describe('load', () => {
	it('fills the status', async () => {
		request.mockResolvedValueOnce(on);
		const vm = createDriveBackupViewModel();
		expect(vm.isLoading).toBe(true);
		await vm.load();
		expect(request).toHaveBeenCalledWith(PATH);
		expect(vm.status).toEqual(on);
		expect(vm.available).toBe(true);
		expect(vm.isLoading).toBe(false);
	});

	it('takes a 404 for a server without the feature', async () => {
		request.mockRejectedValueOnce(httpError(404));
		const vm = createDriveBackupViewModel();
		await vm.load();
		expect(vm.available).toBe(false);
		expect(vm.error).toBeNull();
	});

	it('reports any other failure, and recovers on a retry', async () => {
		request.mockRejectedValueOnce(httpError(500, 'The database is away.'));
		const vm = createDriveBackupViewModel();
		await vm.load();
		expect(vm.available).toBe(true);
		expect(vm.error).toBe('The database is away.');

		request.mockResolvedValueOnce(off);
		await vm.load();
		expect(vm.error).toBeNull();
		expect(vm.status).toEqual(off);
	});
});

describe('the schedule', () => {
	it('turns on with the current interval', async () => {
		const vm = await loaded(connected);
		request.mockResolvedValueOnce(on);
		await vm.setEnabled(true);
		expect(request).toHaveBeenCalledWith(PATH, {
			method: 'PUT',
			body: { enabled: true, intervalDays: 7 }
		});
		expect(vm.status).toEqual(on);
	});

	it('changes the interval without touching the switch', async () => {
		const vm = await loaded(on);
		request.mockResolvedValueOnce({ ...on, intervalDays: 30 });
		await vm.setInterval(30);
		expect(request).toHaveBeenCalledWith(PATH, {
			method: 'PUT',
			body: { enabled: true, intervalDays: 30 }
		});
		expect(vm.status?.intervalDays).toBe(30);
	});

	it('is working while the request is in flight', async () => {
		const vm = await loaded(connected);
		const gate = deferred<DriveBackupStatus>();
		request.mockReturnValueOnce(gate.promise);
		const call = vm.setEnabled(true);
		expect(vm.isWorking).toBe(true);
		gate.resolve(on);
		await call;
		expect(vm.isWorking).toBe(false);
	});

	it('keeps the old status and says why when the save fails', async () => {
		const vm = await loaded(connected);
		request.mockRejectedValueOnce(httpError(500, 'Try later.'));
		await vm.setEnabled(true);
		expect(vm.error).toBe('Try later.');
		expect(vm.status).toEqual(connected);
		expect(vm.isWorking).toBe(false);
	});
});

describe('connect', () => {
	it('returns the consent URL, set to come back here tagged as Drive', async () => {
		const vm = await loaded(off);
		request.mockResolvedValueOnce({ authorizeURL: 'https://accounts.google.com/consent' });
		expect(await vm.connect()).toBe('https://accounts.google.com/consent');

		const [path, options] = request.mock.calls[0];
		const sent = new URL(path, 'https://api.test');
		expect(sent.pathname).toBe(`${PATH}/connect`);
		const returnTo = new URL(sent.searchParams.get('returnTo') ?? '');
		expect(returnTo.origin).toBe(window.location.origin);
		expect(returnTo.searchParams.get('google')).toBe('drive');
		expect(options).toEqual({ method: 'POST' });
	});

	it.each([
		[503, 'Google Drive backup is not available on this server yet.'],
		[400, 'This address cannot receive the Google sign-in.']
	])('explains a %i', async (code, message) => {
		const vm = await loaded(off);
		request.mockRejectedValueOnce(httpError(code, 'invalid_return_to'));
		expect(await vm.connect()).toBeNull();
		expect(vm.error).toBe(message);
	});
});

describe('runNow', () => {
	it('waits for the queued run until lastRunAt changes', async () => {
		const vm = await loaded({ ...on, lastStatus: 'needs_reauth', lastRunAt: RAN });
		expect(vm.needsReconnect).toBe(true);

		request.mockResolvedValueOnce({ queued: true });
		expect(await vm.runNow()).toBe(true);
		expect(request).toHaveBeenCalledWith(`${PATH}/run`, { method: 'POST' });
		expect(vm.isRunPending).toBe(true);
		expect(vm.needsReconnect).toBe(false);

		request.mockResolvedValueOnce({ ...on, lastStatus: 'failed', lastRunAt: RAN + '1' });
		await vm.load();
		expect(vm.isRunPending).toBe(false);
	});

	it('reads the status again when a run already covers this one', async () => {
		const vm = await loaded(on);
		const done: DriveBackupStatus = { ...on, lastStatus: 'ok', lastRunAt: RAN, lastOkAt: RAN };
		request.mockResolvedValueOnce({ queued: false }).mockResolvedValueOnce(done);
		expect(await vm.runNow()).toBe(false);
		expect(vm.status).toEqual(done);
		expect(vm.isRunPending).toBe(false);
	});

	it('on a 409 reloads and asks for a reconnect', async () => {
		const vm = await loaded(on);
		const lost = { ...on, connected: false, needsReauth: true };
		request
			.mockRejectedValueOnce(httpError(409, 'Google Drive is not connected'))
			.mockResolvedValueOnce(lost);
		expect(await vm.runNow()).toBeNull();
		expect(vm.status).toEqual(lost);
		expect(vm.error).toBe('Reconnect Google Drive to back up.');
	});
});

describe('watchRun', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		return () => vi.useRealTimers();
	});

	/** A view model waiting for a run it queued. */
	async function waiting() {
		const vm = await loaded(on);
		request.mockResolvedValueOnce({ queued: true });
		await vm.runNow();
		request.mockClear();
		return vm;
	}

	it('reads the status until the run reports back, then stops', async () => {
		const vm = await waiting();
		vm.watchRun();
		expect(request).not.toHaveBeenCalled();
		request.mockResolvedValueOnce(on);
		await vi.advanceTimersByTimeAsync(3000);
		expect(vm.isRunPending).toBe(true);
		request.mockResolvedValueOnce({ ...on, lastRunAt: RAN, lastStatus: 'ok' });
		await vi.advanceTimersByTimeAsync(3000);
		expect(vm.isRunPending).toBe(false);
		await vi.advanceTimersByTimeAsync(120_000);
		expect(request).toHaveBeenCalledTimes(2);
	});

	it('slows down for a run that takes long', async () => {
		const vm = await waiting();
		request.mockResolvedValue(on);
		vm.watchRun();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(request).toHaveBeenCalledTimes(20);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(request).toHaveBeenCalledTimes(22);
	});

	it('keeps going, quietly, after a failed read', async () => {
		const vm = await waiting();
		vm.watchRun();
		request.mockRejectedValueOnce(httpError(500));
		await vi.advanceTimersByTimeAsync(3000);
		expect(vm.error).toBeNull();
		expect(vm.status).toEqual(on);
		request.mockResolvedValueOnce({ ...on, lastRunAt: RAN });
		await vi.advanceTimersByTimeAsync(3000);
		expect(vm.isRunPending).toBe(false);
	});

	it('drops a read that a change made here has overtaken', async () => {
		const vm = await waiting();
		vm.watchRun();
		const read = deferred<DriveBackupStatus>();
		request.mockReturnValueOnce(read.promise);
		await vi.advanceTimersByTimeAsync(3000);
		request.mockResolvedValueOnce({ ...on, enabled: false });
		await vm.setEnabled(false);
		read.resolve(on);
		await vi.advanceTimersByTimeAsync(0);
		expect(vm.status?.enabled).toBe(false);
	});

	it('reads nothing once stopped, or while the tab is hidden', async () => {
		const vm = await waiting();
		request.mockResolvedValue(on);
		const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
		const stop = vm.watchRun();
		await vi.advanceTimersByTimeAsync(9000);
		expect(request).not.toHaveBeenCalled();
		hidden.mockRestore();
		await vi.advanceTimersByTimeAsync(3000);
		expect(request).toHaveBeenCalledTimes(1);
		stop();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(request).toHaveBeenCalledTimes(1);
	});
});

describe('disconnect', () => {
	it('disconnects and reads the new status', async () => {
		const vm = await loaded(on);
		request.mockResolvedValueOnce(undefined).mockResolvedValueOnce(off);
		expect(await vm.disconnect()).toBe(true);
		expect(request.mock.calls).toEqual([[PATH, { method: 'DELETE' }], [PATH]]);
		expect(vm.status).toEqual(off);
	});

	it('keeps the card up, and busy, until the new status is in', async () => {
		const vm = await loaded(on);
		const gate = deferred<DriveBackupStatus>();
		request.mockResolvedValueOnce(undefined).mockReturnValueOnce(gate.promise);
		const call = vm.disconnect();
		await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
		expect(vm.status).not.toBeNull();
		expect(vm.isWorking).toBe(true);
		gate.resolve(off);
		await call;
		expect(vm.status).toEqual(off);
	});

	it('reads what is left, and keeps the error, when the server refuses', async () => {
		const vm = await loaded(on);
		const stopped = { ...on, enabled: false };
		const reload = deferred<DriveBackupStatus>();
		request
			.mockRejectedValueOnce(httpError(502, 'Google is away.'))
			.mockReturnValueOnce(reload.promise);
		const call = vm.disconnect();
		await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
		expect(vm.isWorking).toBe(true);
		// The server turns the schedule off before it asks Google.
		reload.resolve(stopped);
		expect(await call).toBe(false);
		expect(vm.status).toEqual(stopped);
		expect(vm.error).toBe('Google is away.');
	});

	it('waits for no run once disconnected, even when the answer was lost', async () => {
		const vm = await loaded(on);
		request.mockResolvedValueOnce({ queued: true });
		await vm.runNow();
		expect(vm.isRunPending).toBe(true);

		request
			.mockRejectedValueOnce(APIError.networkFailure(new Error('offline')))
			.mockResolvedValueOnce(off);
		expect(await vm.disconnect()).toBe(false);
		expect(vm.status).toEqual(off);
		expect(vm.isRunPending).toBe(false);
	});

	it('does not claim to be connected when only the re-read fails', async () => {
		const vm = await loaded(on);
		request.mockResolvedValueOnce(undefined).mockRejectedValueOnce(httpError(500, 'Away.'));
		expect(await vm.disconnect()).toBe(true);
		expect(vm.status).toBeNull();
		expect(vm.error).toBe('Away.');
	});
});

describe('open, back from Google', () => {
	it('turns the schedule on and starts the first backup', async () => {
		request
			.mockResolvedValueOnce({ ...connected, intervalDays: 30 })
			.mockResolvedValueOnce({ ...on, intervalDays: 30 })
			.mockResolvedValueOnce({ queued: true });
		const vm = createDriveBackupViewModel();
		expect(await vm.open({ ok: true })).toBe(
			'Google Drive connected. Your first backup is on its way.'
		);
		expect(request.mock.calls).toEqual([
			[PATH],
			[PATH, { method: 'PUT', body: { enabled: true, intervalDays: 30 } }],
			[`${PATH}/run`, { method: 'POST' }]
		]);
		expect(vm.isRunPending).toBe(true);
	});

	it('only starts a backup when the schedule was already on', async () => {
		request
			.mockResolvedValueOnce({ ...on, lastOkAt: RAN, lastStatus: 'needs_reauth' })
			.mockResolvedValueOnce({ queued: true });
		const vm = createDriveBackupViewModel();
		expect(await vm.open({ ok: true })).toBe('Google Drive reconnected. A backup is on its way.');
		expect(request).toHaveBeenCalledTimes(2);
	});

	it.each([
		[undefined, 'Google Drive connected.'],
		[RAN, 'Google Drive reconnected.']
	])('promises no backup when none was queued (last good one: %s)', async (lastOkAt, message) => {
		const status = { ...on, lastOkAt };
		request
			.mockResolvedValueOnce(status)
			.mockResolvedValueOnce({ queued: false })
			.mockResolvedValueOnce(status);
		const vm = createDriveBackupViewModel();
		expect(await vm.open({ ok: true })).toBe(message);
		expect(vm.isRunPending).toBe(false);
	});

	it('starts nothing when the Drive box was left unticked', async () => {
		request.mockResolvedValueOnce(off);
		const vm = createDriveBackupViewModel();
		expect(await vm.open({ ok: true })).toBeNull();
		expect(vm.error).toBe(
			'Google did not grant Drive access. Connect again and tick the Google Drive box.'
		);
		expect(request).toHaveBeenCalledTimes(1);
	});

	it('starts no backup when the schedule could not be turned on', async () => {
		request.mockResolvedValueOnce(connected).mockRejectedValueOnce(httpError(500, 'Away.'));
		const vm = createDriveBackupViewModel();
		expect(await vm.open({ ok: true })).toBeNull();
		expect(vm.error).toBe('Away.');
		expect(request).toHaveBeenCalledTimes(2);
	});

	it('shows why Google sent an error', async () => {
		request.mockResolvedValueOnce(off);
		const vm = createDriveBackupViewModel();
		expect(await vm.open({ ok: false, message: 'Declined.' })).toBeNull();
		expect(vm.error).toBe('Declined.');
		expect(vm.status).toEqual(off);
	});

	it('finishes the return after a retried load, and only once', async () => {
		request.mockRejectedValueOnce(httpError(500, 'Away.'));
		const vm = createDriveBackupViewModel();
		expect(await vm.open({ ok: true })).toBeNull();
		expect(vm.error).toBe('Away.');

		request.mockResolvedValueOnce(on).mockResolvedValueOnce({ queued: true });
		expect(await vm.open()).toMatch(/^Google Drive connected/);

		request.mockClear();
		request.mockResolvedValueOnce(on);
		expect(await vm.open()).toBeNull();
		expect(request).toHaveBeenCalledTimes(1);
	});
});

describe('the address', () => {
	it('tags where Google comes back to, minus an earlier result', () => {
		expect(
			driveReturnTo(new URL('https://app.test/settings/account?status=error&reason=x&google=drive'))
		).toBe('https://app.test/settings/account?google=drive');
	});

	it('reads only a Drive return', () => {
		const at = (query: string) => readDriveReturn(new URL(`https://app.test/s?${query}`));
		expect(at('google=drive&status=ok')).toEqual({ ok: true });
		expect(at('status=ok')).toBeNull();
		expect(at('google=gmail&status=ok')).toBeNull();
		expect(at('google=drive')).toBeNull();
		expect(at('google=drive&status=error&reason=access_denied')).toEqual({
			ok: false,
			message: 'You declined access in Google, so Google Drive was not connected.'
		});
		expect(at('google=drive&status=error&reason=odd')).toEqual({
			ok: false,
			message: 'Google Drive could not be connected.'
		});
		expect(at('google=drive&status=error&reason=account_mismatch')).toEqual({
			ok: false,
			message:
				'Lumina uses one Google account. To back up to a different one, disconnect Google Drive first, and Calendar and Gmail too if they are connected.'
		});
	});
});
