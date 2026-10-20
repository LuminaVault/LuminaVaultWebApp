/**
 * "What I learned this week": the /today section, its deep link, and the
 * Home row that points at it.
 *
 * The Home row is two lazy chunks deep (`HomeExtras`, then the row), and
 * every answer on /today is optimistic, so a built app is the honest place
 * to check both: the item has to leave at the click, the request has to go
 * to the right endpoint with the right body, and a refusal has to put the
 * item back.
 */

import type { Page } from '@playwright/test';
import { withStatus } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';
import { learnedDigest } from './fixtures/payloads';

test.use({ locale: 'en-US', timezoneId: 'America/Los_Angeles' });

const [soulChange] = learnedDigest.soulChanges;
const [firstMemory, secondMemory] = learnedDigest.memories;

function section(page: Page) {
	return page.getByRole('region', { name: 'What I learned this week' });
}

function aboutYou(page: Page) {
	return section(page).getByRole('region', { name: 'About you' });
}

function decisions(page: Page) {
	return section(page).getByRole('region', { name: 'Your decisions & preferences' });
}

function toast(page: Page, text: string) {
	return page.locator('[data-sonner-toast]').getByText(text);
}

test.describe('what I learned this week on today', () => {
	test('renders both groups above "To revisit", with the window and privacy note', async ({
		page,
		api
	}) => {
		await gotoApp(page, '/today');

		await expect(section(page).getByText('Private to you')).toBeVisible();
		await expect(section(page).getByText('Jan 8 – Jan 15')).toBeVisible();
		await expect(aboutYou(page).getByText(soulChange.title)).toBeVisible();
		await expect(aboutYou(page).getByText(soulChange.summary)).toBeVisible();
		await expect(decisions(page).getByRole('listitem')).toHaveCount(2);
		await expect(decisions(page).getByText(firstMemory.snippet)).toBeVisible();
		await expect(decisions(page).getByText('Decision', { exact: true })).toBeVisible();
		await expect(decisions(page).getByText('Preference', { exact: true })).toBeVisible();

		const edit = decisions(page)
			.getByRole('listitem')
			.filter({ hasText: firstMemory.snippet })
			.getByRole('link', { name: 'Edit' });
		await expect(edit).toHaveAttribute('href', `/memories?memory=${firstMemory.id}`);

		// First on the page: the digest heading comes before "To revisit".
		const headings = await page.getByRole('heading', { level: 2 }).allTextContents();
		expect(headings.indexOf('What I learned this week')).toBeLessThan(
			headings.indexOf('To revisit')
		);
		expect(api.callsTo('GET', '/v1/me/learned')).toHaveLength(1);
	});

	test('keeping a SOUL change removes it and approves it', async ({ page, api }) => {
		await gotoApp(page, '/today');

		await aboutYou(page).getByRole('button', { name: 'Keep' }).click();

		await expect(aboutYou(page)).toBeHidden();
		await expect(toast(page, 'Kept')).toBeVisible();
		expect(api.callsTo('POST', `/v1/me/improvement/changes/${soulChange.id}/approve`)).toHaveLength(
			1
		);
		expect(api.callsTo('POST', `/v1/me/improvement/changes/${soulChange.id}/reject`)).toHaveLength(
			0
		);
	});

	test('keeping and forgetting memories patch their review state', async ({ page, api }) => {
		await gotoApp(page, '/today');

		const first = decisions(page).getByRole('listitem').filter({ hasText: firstMemory.snippet });
		await first.getByRole('button', { name: 'Keep' }).click();
		await expect(first).toBeHidden();
		await expect(toast(page, 'Kept')).toBeVisible();

		const second = decisions(page).getByRole('listitem').filter({ hasText: secondMemory.snippet });
		await second.getByRole('button', { name: 'Forget' }).click();
		await expect(decisions(page)).toBeHidden();
		await expect(toast(page, 'Forgotten')).toBeVisible();

		const kept = api.callsTo('PATCH', `/v1/memory/${firstMemory.id}`);
		expect(kept).toHaveLength(1);
		expect(kept[0].body).toEqual({ reviewState: 'approved' });
		const forgotten = api.callsTo('PATCH', `/v1/memory/${secondMemory.id}`);
		expect(forgotten).toHaveLength(1);
		expect(forgotten[0].body).toEqual({ reviewState: 'rejected' });
	});

	test('a refused answer brings the item back and says so', async ({ page, api }) => {
		api.override(
			`POST /v1/me/improvement/changes/${soulChange.id}/reject`,
			withStatus(500, { error: 'boom' })
		);
		await gotoApp(page, '/today');

		await aboutYou(page).getByRole('button', { name: 'Forget' }).click();

		await expect(toast(page, "Couldn't save that — try again.")).toBeVisible();
		await expect(aboutYou(page).getByText(soulChange.title)).toBeVisible();
		expect(api.callsTo('POST', `/v1/me/improvement/changes/${soulChange.id}/reject`)).toHaveLength(
			1
		);
	});

	test('an empty digest says so', async ({ page, api }) => {
		api.override('GET /v1/me/learned', { ...learnedDigest, soulChanges: [], memories: [] });
		await gotoApp(page, '/today');

		await expect(
			section(page).getByText("Nothing new to confirm — I'll check again next week.")
		).toBeVisible();
	});

	test('/today?learned=1 lands on the section', async ({ page }) => {
		await gotoApp(page, '/today?learned=1');

		const heading = section(page).getByRole('heading', { name: 'What I learned this week' });
		await expect(heading).toBeFocused();
		await expect(heading).toBeInViewport();
	});
});

test.describe('confirm what I learned on home', () => {
	test('the row counts what is waiting and links to the section', async ({ page }) => {
		await gotoApp(page, '/home');

		const row = page.getByRole('link', { name: /Confirm what I learned/ });
		await expect(row).toHaveText(/3 new/);
		await expect(row).toHaveAttribute('href', '/today?learned=1');

		await row.click();
		await expect(page).toHaveURL(/\/today\?learned=1$/);
		await expect(
			section(page).getByRole('heading', { name: 'What I learned this week' })
		).toBeFocused();
	});

	test('no row when nothing is waiting', async ({ page, api }) => {
		api.override('GET /v1/me/learned', { ...learnedDigest, soulChanges: [], memories: [] });
		await gotoApp(page, '/home');

		await expect(page.getByRole('button', { name: /^Your week:/ })).toBeVisible();
		await expect(page.getByRole('link', { name: /Confirm what I learned/ })).toBeHidden();
	});
});
