/** The Drive backup card against a mocked API: what each status shows, and what each control does. */
import '../../../routes/layout.css';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { APIError } from '#lib/api/errors.js';

const { request, toastSuccess, toastInfo } = vi.hoisted(() => ({
	request: vi.fn(),
	toastSuccess: vi.fn(),
	toastInfo: vi.fn()
}));
vi.mock('#lib/stores/session.svelte.js', () => ({ session: { api: { request } } }));
vi.mock('svelte-sonner', () => ({ toast: { success: toastSuccess, info: toastInfo } }));

import {
	createDriveBackupViewModel,
	type DriveBackupStatus
} from '#lib/settings/drive-backup.svelte.js';
import DriveBackupCard from './DriveBackupCard.svelte';

const off: DriveBackupStatus = {
	enabled: false,
	intervalDays: 7,
	connected: false,
	needsReauth: false
};
const on: DriveBackupStatus = {
	...off,
	enabled: true,
	connected: true,
	accountEmail: 'ada@example.com'
};
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const good = { lastStatus: 'ok', lastRunAt: hoursAgo(2), lastOkAt: hoursAgo(2) } as const;

const REAUTH = "Google stopped accepting Lumina's access. Reconnect Google Drive.";

async function show(status: DriveBackupStatus, navigate = vi.fn()) {
	request.mockResolvedValueOnce(status);
	const vm = createDriveBackupViewModel();
	await vm.load();
	request.mockClear();
	const screen = await render(DriveBackupCard, { vm, onRetry: () => void vm.load(), navigate });
	return { vm, screen, navigate };
}

beforeEach(() => {
	request.mockReset();
	toastSuccess.mockReset();
	toastInfo.mockReset();
});

describe('DriveBackupCard', () => {
	it('connects through Google', async () => {
		const { screen, navigate } = await show(off);
		await expect
			.element(
				screen.getByText(
					'Lumina saves a full export to a "Lumina Backups" folder in your Google Drive and keeps the last 3. It can only see files it created.'
				)
			)
			.toBeVisible();
		expect(screen.getByRole('switch').query()).toBeNull();
		expect(screen.getByRole('button', { name: 'Disconnect' }).query()).toBeNull();

		request.mockResolvedValueOnce({ authorizeURL: 'https://accounts.google.com/consent' });
		const connect = screen.getByRole('button', { name: 'Connect Google Drive' });
		await connect.click();
		await vi.waitFor(() =>
			expect(navigate).toHaveBeenCalledWith('https://accounts.google.com/consent')
		);
		await expect.element(connect).toBeDisabled();

		// Back from Google with the browser's Back button, out of the page cache.
		window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
		await expect.element(connect).toBeEnabled();
	});

	it('shows the connect state for a run that found no connection', async () => {
		const { screen } = await show({ ...off, lastStatus: 'not_connected', lastRunAt: hoursAgo(1) });
		await expect
			.element(screen.getByRole('button', { name: 'Connect Google Drive' }))
			.toBeVisible();
		expect(screen.getByText(/failed|stopped/).query()).toBeNull();
	});

	it('shows the last good backup', async () => {
		const { screen } = await show({ ...on, ...good, lastBytes: 12 * 1024 * 1024 });
		await expect.element(screen.getByText('Last backup 2h ago, 12 MB.')).toBeVisible();
		await expect.element(screen.getByText('Connected as ada@example.com')).toBeVisible();
		await expect
			.element(
				screen.getByText('Disconnecting stops backups. Copies already in your Drive stay there.')
			)
			.toBeVisible();
	});

	it('reads naturally right after a backup', async () => {
		const { screen } = await show({ ...on, ...good, lastOkAt: hoursAgo(0), lastBytes: 2048 });
		await expect.element(screen.getByText('Last backup just now, 2.0 KB.')).toBeVisible();
	});

	it.each([
		['quota', "Your Google Drive is full, so the last backup didn't fit."],
		['too_large', 'Your vault is over 4 GB, too large to back up as one file.'],
		['failed', 'The last backup failed. Lumina will try again.'],
		['needs_reauth', REAUTH]
	] as const)('%s: names the problem and the good copy that exists', async (lastStatus, line) => {
		const { screen } = await show({ ...on, ...good, lastStatus, lastBytes: 2048 });
		await expect.element(screen.getByText(line)).toBeVisible();
		await expect.element(screen.getByText('Last good backup 2h ago, 2.0 KB.')).toBeVisible();
	});

	it('promises no retry while the schedule is off', async () => {
		const { screen } = await show({ ...on, enabled: false, lastStatus: 'failed' });
		await expect
			.element(screen.getByText('The last backup failed.', { exact: true }))
			.toBeVisible();
		expect(screen.getByText(/try again/).query()).toBeNull();
	});

	it.each([
		{ ...on, connected: false, needsReauth: true },
		{ ...on, lastStatus: 'needs_reauth' as const }
	])('offers a reconnect, and a way out', async (status) => {
		const { screen } = await show(status);
		await expect.element(screen.getByText(REAUTH, { exact: true })).toBeVisible();
		await expect
			.element(screen.getByRole('button', { name: 'Reconnect Google Drive' }))
			.toBeVisible();
		await expect.element(screen.getByRole('button', { name: 'Disconnect' })).toBeVisible();
	});

	it('backs up now, and replaces an old problem with the wait', async () => {
		const { screen } = await show({ ...on, lastStatus: 'failed', lastRunAt: hoursAgo(1) });
		request.mockResolvedValueOnce({ queued: true });
		await screen.getByRole('button', { name: 'Back up now' }).click();
		await expect
			.element(screen.getByText('A backup is on its way. This can take a few minutes.'))
			.toBeVisible();
		expect(screen.getByText(/The last backup failed/).query()).toBeNull();
		expect(toastSuccess).toHaveBeenCalledWith('Backup started.');
	});

	it('says when a backup from the last hour covers this one', async () => {
		const { screen } = await show(on);
		request.mockResolvedValueOnce({ queued: false }).mockResolvedValueOnce(on);
		await screen.getByRole('button', { name: 'Back up now' }).click();
		await vi.waitFor(() =>
			expect(toastInfo).toHaveBeenCalledWith(
				'Lumina already started a backup within the last hour. Try again later.'
			)
		);
		expect(toastSuccess).not.toHaveBeenCalled();
	});

	it('says when the first backup comes if none was queued', async () => {
		const { screen } = await show(on);
		const line = 'No backup yet. Lumina makes the first one within two hours.';
		await expect.element(screen.getByText(line)).toBeVisible();

		request.mockResolvedValueOnce({ queued: true });
		await screen.getByRole('button', { name: 'Back up now' }).click();
		await expect.element(screen.getByText(/A backup is on its way/)).toBeVisible();
		expect(screen.getByText(line).query()).toBeNull();
	});

	it.each([
		['not connected', off],
		['the schedule is off', { ...on, enabled: false }],
		['a run already reported back', { ...on, lastStatus: 'failed', lastRunAt: hoursAgo(1) }],
		['a good backup exists', { ...on, ...good }]
	] as const)('promises no first backup when %s', async (_, status) => {
		const { screen } = await show(status);
		await expect.element(screen.getByText('Back up to Google Drive')).toBeVisible();
		expect(screen.getByText(/No backup yet/).query()).toBeNull();
	});

	it('puts the switch and the select back when a save fails', async () => {
		const { screen } = await show(on);
		const failure = () =>
			APIError.httpError(
				500,
				new TextEncoder().encode(JSON.stringify({ error: { message: 'Away.' } }))
			);
		const toggle = screen.getByRole('switch', { name: 'Back up on a schedule' });
		const often = screen.getByRole('combobox', { name: 'How often' });
		await expect.element(toggle).toBeChecked();
		await expect.element(often).toHaveDisplayValue('Every week');

		request.mockRejectedValueOnce(failure());
		await toggle.click();
		await expect.element(screen.getByRole('alert')).toHaveTextContent('Away.');
		await expect.element(toggle).toBeChecked();

		request.mockRejectedValueOnce(failure());
		await often.selectOptions('Every month');
		await vi.waitFor(() =>
			expect(request).toHaveBeenLastCalledWith('/v1/me/backup/drive', {
				method: 'PUT',
				body: { enabled: true, intervalDays: 30 }
			})
		);
		await expect.element(often).toHaveDisplayValue('Every week');
	});

	it('works from the keyboard and is disabled while working', async () => {
		const { screen } = await show(on);
		let answer!: (status: DriveBackupStatus) => void;
		request.mockReturnValueOnce(
			new Promise((resolve) => {
				answer = resolve;
			})
		);
		const toggle = screen.getByRole('switch', { name: 'Back up on a schedule' });
		(toggle.element() as HTMLElement).focus();
		await userEvent.keyboard(' ');

		await expect.element(toggle).toBeDisabled();
		await expect.element(screen.getByRole('combobox', { name: 'How often' })).toBeDisabled();
		for (const name of ['Back up now', 'Disconnect']) {
			await expect.element(screen.getByRole('button', { name })).toBeDisabled();
		}
		answer({ ...on, enabled: false });
		await expect.element(toggle).toBeEnabled();
		await expect.element(toggle).not.toBeChecked();
	});

	it('disconnects', async () => {
		const { screen } = await show(on);
		request.mockResolvedValueOnce(undefined).mockResolvedValueOnce(off);
		await screen.getByRole('button', { name: 'Disconnect' }).click();
		await expect
			.element(screen.getByRole('button', { name: 'Connect Google Drive' }))
			.toBeVisible();
		await expect
			.element(screen.getByRole('button', { name: 'Connect Google Drive' }))
			.toHaveFocus();
		expect(toastSuccess).toHaveBeenCalledWith('Google Drive disconnected.');
	});

	it('is absent, title included, on a server without the feature', async () => {
		request.mockRejectedValueOnce(APIError.httpError(404, new Uint8Array()));
		const vm = createDriveBackupViewModel();
		const screen = await render(DriveBackupCard, { vm, onRetry: vi.fn() });
		expect(screen.container.textContent?.trim()).toBe('');
		await vm.load();
		await vi.waitFor(() => expect(vm.available).toBe(false));
		expect(screen.container.textContent?.trim()).toBe('');
	});

	it('offers a retry when the status cannot be read', async () => {
		request.mockRejectedValueOnce(APIError.httpError(500, new Uint8Array()));
		const vm = createDriveBackupViewModel();
		await vm.load();
		const screen = await render(DriveBackupCard, { vm, onRetry: () => void vm.load() });
		await expect.element(screen.getByRole('alert')).toBeVisible();
		request.mockResolvedValueOnce(off);
		await screen.getByRole('button', { name: 'Retry' }).click();
		await expect
			.element(screen.getByRole('button', { name: 'Connect Google Drive' }))
			.toBeVisible();
	});

	it('fits a 320 px wide screen', async () => {
		await page.viewport(320, 700);
		const { screen } = await show({
			...on,
			...good,
			lastStatus: 'needs_reauth',
			lastBytes: 2048,
			accountEmail: 'a.very.long.address.without.any.break@subdomain.example-company.com'
		});
		await expect.element(screen.getByText(REAUTH, { exact: true })).toBeVisible();
		const card = screen.container.querySelector('section')!;
		expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
	});
});
