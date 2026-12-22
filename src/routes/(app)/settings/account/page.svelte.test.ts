/** The Account page's part of the Google Drive return: read it, clear it, act on it once. */
import { beforeEach, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';

const { request, goto, page, toastSuccess } = vi.hoisted(() => ({
	request: vi.fn(),
	goto: vi.fn(),
	page: { url: new URL('https://app.test/settings/account'), state: {} },
	toastSuccess: vi.fn()
}));
vi.mock('#lib/stores/session.svelte.js', () => ({ session: { api: { request } } }));
vi.mock('$app/navigation', () => ({ goto }));
vi.mock('$app/state', () => ({ page }));
vi.mock('svelte-sonner', () => ({ toast: { success: toastSuccess } }));

import AccountPage from './+page.svelte';

const on = { enabled: true, intervalDays: 7, connected: true, needsReauth: false };

beforeEach(() => {
	request.mockReset();
	goto.mockReset();
	toastSuccess.mockReset();
});

it('starts the first backup and takes the result out of the address', async () => {
	page.url = new URL('https://app.test/settings/account?google=drive&status=ok');
	request.mockResolvedValueOnce(on).mockResolvedValueOnce({ queued: true });
	const screen = await render(AccountPage);

	await expect
		.element(screen.getByRole('heading', { name: 'Back up to Google Drive' }))
		.toBeVisible();
	await vi.waitFor(() =>
		expect(toastSuccess).toHaveBeenCalledWith(
			'Google Drive connected. Your first backup is on its way.'
		)
	);
	expect(goto).toHaveBeenCalledExactlyOnceWith('/settings/account', {
		shallow: true,
		replace: true,
		state: page.state
	});
	const titles = [...screen.container.querySelectorAll('h2')].map((h) => h.textContent);
	expect(titles).toEqual([
		'Signed in as',
		'Export everything',
		'Back up to Google Drive',
		'Delete this account'
	]);
});

it('only reads the status on an ordinary visit', async () => {
	page.url = new URL('https://app.test/settings/account');
	request.mockResolvedValueOnce(on);
	const screen = await render(AccountPage);
	await expect.element(screen.getByRole('button', { name: 'Back up now' })).toBeVisible();
	expect(request).toHaveBeenCalledTimes(1);
	expect(goto).not.toHaveBeenCalled();
});
