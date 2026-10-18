/**
 * "To revisit": the Home card, the /today list and the /memories control.
 *
 * The card is two lazy chunks deep on Home (`HomeExtras`, then the card), so
 * a built app is the only honest place to see it at all. Every answer is
 * optimistic, which is exactly the part a unit test cannot catch going
 * wrong in a real page: the item has to leave at the click, the request has
 * to carry the action, and a refusal has to put the item back.
 */

import type { Page } from '@playwright/test';
import { withStatus } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';
import { resurfaceItems } from './fixtures/payloads';

test.use({ locale: 'en-US', timezoneId: 'America/Los_Angeles' });

const [first, second, third] = resurfaceItems;

function card(page: Page) {
	return page.getByRole('region', { name: 'To revisit' });
}

test.describe('to revisit on home', () => {
	test('shows the first of three, and the glance counts what is waiting', async ({ page, api }) => {
		await gotoApp(page, '/home');

		await expect(card(page).getByRole('link', { name: first.snippet })).toHaveAttribute(
			'href',
			`/memories?memory=${first.memoryId}`
		);
		await expect(card(page).getByText(first.why)).toBeVisible();
		await expect(card(page).getByText('1 of 3')).toBeVisible();

		// The tile used to count a field `/v1/me/today` never sends: always 0.
		const glance = page.getByLabel('At a glance');
		await expect(
			glance.getByText('To revisit', { exact: true }).locator('xpath=following-sibling::p[1]')
		).toHaveText(String(resurfaceItems.length));

		const asked = api.callsTo('GET', '/v1/me/resurface').map((call) => call.search);
		expect(asked).toContain('?limit=3');
		expect(asked).toContain('?limit=10');
		expect(api.callsTo('GET', '/v1/me/today')).toHaveLength(0);
	});

	test('an answer is sent, confirmed, and moves on to the next memory', async ({ page, api }) => {
		await gotoApp(page, '/home');
		await card(page).getByRole('button', { name: 'Soon' }).click();

		await expect(card(page).getByRole('link', { name: second.snippet })).toBeVisible();
		// The next card's Soon button carries the same text as its hint, so
		// look for the confirmation in the toast region only.
		await expect(
			page.locator('[data-sonner-toast]').getByText('See it again in 3 days')
		).toBeVisible();
		expect(api.callsTo('POST', `/v1/memory/${first.memoryId}/review`)).toHaveLength(1);
		await expect(card(page).getByText('2 of 3')).toBeVisible();
	});

	test('the card is gone once all three are answered', async ({ page }) => {
		await gotoApp(page, '/home');

		await card(page).getByRole('button', { name: 'Keep' }).click();
		await expect(card(page).getByRole('link', { name: second.snippet })).toBeVisible();
		await card(page).getByRole('button', { name: 'Later' }).click();
		await expect(card(page).getByRole('link', { name: third.snippet })).toBeVisible();
		await card(page).getByRole('button', { name: 'Never' }).click();

		await expect(card(page)).toBeHidden();
		await expect(page.getByText("Won't show this again")).toBeVisible();
	});

	test('a refused answer brings the memory back and says so', async ({ page, api }) => {
		api.override(`POST /v1/memory/${first.memoryId}/review`, withStatus(500, { error: 'boom' }));
		await gotoApp(page, '/home');

		await card(page).getByRole('button', { name: 'Later' }).click();

		await expect(page.getByText("Couldn't save that — try again.")).toBeVisible();
		await expect(card(page).getByRole('link', { name: first.snippet })).toBeVisible();
		await expect(card(page).getByText('1 of 3')).toBeVisible();
	});

	test('nothing to revisit renders no card', async ({ page, api }) => {
		api.override('GET /v1/me/resurface', { items: [] });
		await gotoApp(page, '/home');

		await expect(page.getByRole('button', { name: /^Your week:/ })).toBeVisible();
		await expect(card(page)).toBeHidden();
	});
});

test.describe('to revisit on today', () => {
	test('lists up to ten, counts them, and answers in place', async ({ page, api }) => {
		await gotoApp(page, '/today');

		const section = page.getByRole('region', { name: 'To revisit' });
		await expect(section.getByRole('listitem')).toHaveCount(resurfaceItems.length);
		expect(api.callsTo('GET', '/v1/me/resurface').map((call) => call.search)).toContain(
			'?limit=10'
		);
		// The tile that used to be "Memories today", stuck at 0.
		await expect(
			page.getByText('To revisit', { exact: true }).first().locator('xpath=following-sibling::p[1]')
		).toHaveText(String(resurfaceItems.length));

		const row = section.getByRole('listitem').filter({ hasText: second.snippet });
		await row.getByRole('button', { name: 'Never' }).click();

		await expect(row).toBeHidden();
		await expect(section.getByRole('listitem')).toHaveCount(resurfaceItems.length - 1);
		await expect(page.getByText("Won't show this again")).toBeVisible();
		expect(api.callsTo('POST', `/v1/memory/${second.memoryId}/review`)).toHaveLength(1);
	});
});

test.describe('see this again on memories', () => {
	test('schedules the selected memory and says when it comes back', async ({ page, api }) => {
		await gotoApp(page, '/memories');

		const group = page.getByRole('group', { name: 'See this again' });
		// The moderation "Keep" is for pending memories only; no second one here.
		await expect(group.getByRole('button')).toHaveText(['Soon', 'Later', 'Never']);

		await group.getByRole('button', { name: 'Later' }).click();

		await expect(group.getByRole('button', { name: 'Later' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		// `payloads.NOW` (Jan 15) plus the server's 30 days.
		await expect(page.getByRole('status').filter({ hasText: 'Comes back Feb 14' })).toBeVisible();
		expect(api.callsTo('POST', '/v1/memory/mem-1/review')).toHaveLength(1);
	});
});
