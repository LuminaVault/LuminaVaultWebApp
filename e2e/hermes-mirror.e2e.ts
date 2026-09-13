/**
 * The Hermes mirror on the web: the status card under Settings › Hermes in
 * its three states (dashboard takes the token, dashboard behind the OAuth
 * gate, no Hermes of the user's own), one action through it, and the two
 * places the mirror leaks into elsewhere — the "From your Hermes" group on
 * /skills and the Crons card on /home.
 *
 * Everything the server would say comes from `fixtures/api-mock.ts`; the
 * routes and codes mirror `LuminaVaultServer/docs/HANDOFF-hermes-mirror.md`.
 */

import type { Page } from '@playwright/test';
import { withStatus } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';
import * as p from './fixtures/payloads';

/** The `SettingsSection` the card renders — the one headed "Hermes mirror". */
function mirrorCard(page: Page) {
	return page
		.locator('main section')
		.filter({ has: page.getByRole('heading', { name: 'Hermes mirror', exact: true }) });
}

test.describe('Hermes mirror card', () => {
	test('a dashboard that takes the token: counts, vault state and every action offered', async ({
		page,
		api
	}) => {
		await gotoApp(page, '/settings/hermes');
		const card = mirrorCard(page);
		await expect(card).toBeVisible();

		// The probe ran, and nothing is shouting.
		expect(api.calls.some((c) => c.path === '/v1/hermes/mirror/status')).toBe(true);
		await expect(page.locator('main').getByRole('alert')).toHaveCount(0);

		await expect(card).toContainText('Your Hermes');
		await expect(card).toContainText('Up to date');
		await expect(card).toContainText('Found, not imported');
		await expect(card).toContainText(p.hermesMirrorStatus.vaultPath);
		await expect(card).toContainText('Not installed');

		for (const [label, value] of [
			['Skills', '4'],
			['Jobs', '2'],
			['Vault files', '120'],
			['Sessions imported', '12']
		]) {
			const tile = card
				.locator('div')
				.filter({ hasText: new RegExp(`^\\s*${label}\\s*${value}\\s*$`) });
			await expect(tile, `${label} tile`).toHaveCount(1);
		}

		for (const name of [
			'Sync now',
			'Import vault',
			'Import past sessions',
			'Install nightly compile'
		]) {
			await expect(card.getByRole('button', { name, exact: true })).toBeEnabled();
		}
		// vaultState is `detected`, so creation is not offered.
		await expect(card.getByRole('button', { name: 'Create vault on my Hermes' })).toHaveCount(0);
	});

	test('a dashboard behind the OAuth gate: the loopback fix, and writes disabled', async ({
		page,
		api
	}) => {
		api.override('GET /v1/hermes/mirror/status', p.hermesMirrorStatusOauthOnly);
		await gotoApp(page, '/settings/hermes');
		const card = mirrorCard(page);

		const issue = card.getByTestId('mirror-dashboard-issue');
		await expect(issue).toBeVisible();
		await expect(issue).toHaveAttribute('role', 'alert');
		await expect(issue).toContainText('behind its sign-in page');
		await expect(issue).toContainText('127.0.0.1');
		await expect(issue).toContainText('reverse proxy or tunnel');

		await expect(card).toContainText('Partly synced');
		await expect(card).toContainText('hermes_dashboard_auth_mode_unsupported');

		// Reads still work through the API server; writes need the dashboard.
		await expect(card.getByRole('button', { name: 'Sync now' })).toBeEnabled();
		for (const name of ['Import vault', 'Import past sessions', 'Install nightly compile']) {
			await expect(card.getByRole('button', { name, exact: true })).toBeDisabled();
		}
	});

	test('no Hermes of your own: the card is not rendered and the mirror is never asked', async ({
		page,
		api
	}) => {
		api.override('GET /v1/settings/hermes', withStatus(404, { error: { message: 'not_found' } }));
		await gotoApp(page, '/settings/hermes');

		await expect(page.getByRole('heading', { name: 'Managed Hermes' })).toBeVisible();
		await expect(mirrorCard(page)).toHaveCount(0);
		await expect(page.locator('main').getByRole('alert')).toHaveCount(0);
		expect(api.calls.filter((c) => c.path.startsWith('/v1/hermes/mirror/'))).toEqual([]);
	});

	test('Sync now posts, refreshes the counts and announces the result', async ({ page, api }) => {
		await gotoApp(page, '/settings/hermes');
		const card = mirrorCard(page);
		await expect(card.getByRole('button', { name: 'Sync now' })).toBeEnabled();

		await card.getByRole('button', { name: 'Sync now' }).click();

		const notice = card.getByTestId('mirror-notice');
		await expect(notice).toHaveAttribute('aria-live', 'polite');
		await expect(notice).toHaveText('Synced — 5 skills, 2 jobs, 120 vault files.');
		await expect(notice.getByRole('status')).toHaveCount(1);
		await expect(card.locator('div').filter({ hasText: /^\s*Skills\s*5\s*$/ })).toHaveCount(1);

		const sync = api.calls.filter((c) => c.path === '/v1/hermes/mirror/sync');
		expect(sync).toHaveLength(1);
		expect(sync[0]?.method).toBe('POST');
	});
});

test.describe('the mirror elsewhere', () => {
	test('/skills groups mirrored skills under "From your Hermes" with a toggle and no run figures', async ({
		page,
		api
	}) => {
		await gotoApp(page, '/skills');

		const section = page.getByTestId('hermes-skills-section');
		await expect(section.getByRole('heading', { name: 'From your Hermes (1)' })).toBeVisible();
		await expect(section).toContainText('kb-compile');
		// The LuminaVault list keeps its own skills only.
		await expect(page.getByRole('list', { name: 'LuminaVault skills' })).not.toContainText(
			'kb-compile'
		);

		// The row is a button named by its whole text (title, badge, description).
		await section.getByRole('button', { name: /^kb-compile/ }).click();
		const detail = page.locator('main').getByRole('heading', { level: 2, name: 'kb-compile' });
		await expect(detail).toBeVisible();
		await expect(page.locator('main')).toContainText('Runs on your Hermes');
		await expect(page.locator('main')).not.toContainText('Daily runs');

		await section.getByRole('switch', { name: 'kb-compile enabled on Hermes' }).click();
		await expect(page.getByText('kb-compile disabled on your Hermes.')).toBeVisible();
		const put = api.calls.find((c) => c.path === '/v1/hermes/mirror/skills/kb-compile');
		expect(put?.method).toBe('PUT');
		await expect(
			section.getByRole('switch', { name: 'kb-compile enabled on Hermes' })
		).toHaveAttribute('aria-checked', 'false');
	});

	test('/dashboard Crons prefers the live mirror and marks a snapshot', async ({ page, api }) => {
		// The KPI page moved off /home when home became the capture surface.
		await gotoApp(page, '/dashboard');
		const crons = page.locator('main').locator('[data-slot="card"]', {
			has: page.locator('[data-slot="card-title"]', { hasText: /^Crons$/ })
		});
		await expect(crons).toContainText('Nightly compile');
		await expect(crons).toContainText('0 3 * * *');
		await expect(crons).toContainText('paused');
		await expect(crons.getByTestId('crons-snapshot-badge')).toHaveCount(0);

		api.override('GET /v1/hermes/mirror/jobs', { ...p.hermesMirrorJobs, source: 'snapshot' });
		await page.reload();
		await expect(page.locator('header h1')).toBeVisible();
		const badge = page.locator('main').getByTestId('crons-snapshot-badge');
		await expect(badge).toBeVisible();
		await expect(page.locator('main')).toContainText('Hermes did not answer');
	});
});
