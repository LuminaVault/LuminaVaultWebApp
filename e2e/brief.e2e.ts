/**
 * The daily brief: the first tab on /today, its cards and reactions, the
 * open-loops card's commitments and "See all", and the morning Home row.
 *
 * Every action is optimistic, so a built app is the honest place to check
 * that the change shows at the click, the request goes to the right endpoint
 * with the right body, and a refusal puts things back and says so.
 */

import type { Page } from '@playwright/test';
import { withStatus } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';
import { brief, doneCommitments, openCommitments } from './fixtures/payloads';

test.use({ locale: 'en-US', timezoneId: 'America/Los_Angeles' });

const FEEDBACK = (cardId: string) => `/v1/me/brief/${brief.id}/cards/${cardId}/feedback`;

function cards(page: Page) {
	return page.getByRole('list', { name: 'Brief cards' });
}

function card(page: Page, title: string) {
	return cards(page).getByRole('article', { name: title });
}

function toast(page: Page, text: string) {
	return page.locator('[data-sonner-toast]').getByText(text);
}

test.describe('the brief tab on today', () => {
	test('comes first in the Today tabs, and Review keeps /today', async ({ page }) => {
		await gotoApp(page, '/today/brief');

		const tabs = page.getByRole('navigation', { name: 'Today sections' }).getByRole('link');
		await expect(tabs).toHaveText(['Brief', 'Review', 'Achievements', 'Health']);
		await expect(tabs.first()).toHaveAttribute('href', '/today/brief');
		await expect(tabs.first()).toHaveAttribute('aria-current', 'page');
		await expect(tabs.nth(1)).toHaveAttribute('href', '/today');
	});

	test('renders the cards in server order, with why lines and the end note', async ({
		page,
		api
	}) => {
		await gotoApp(page, '/today/brief');

		await expect(cards(page).getByRole('heading', { level: 2 })).toHaveText([
			'Today',
			'Open loops',
			'To revisit',
			'Low tide at 4pm'
		]);
		// Markdown body, rendered.
		await expect(card(page, 'Today').locator('strong', { hasText: '10:00' })).toBeVisible();
		await expect(card(page, 'Today').getByText('2 events on your calendar')).toBeVisible();
		// A kind this client doesn't know is an ordinary card.
		await expect(
			card(page, 'Low tide at 4pm').getByText('Good for the coastal walk you mentioned.')
		).toBeVisible();
		await expect(
			card(page, 'To revisit').getByRole('link', { name: 'Open memory' })
		).toHaveAttribute('href', '/memories?memory=mem-1');
		await expect(page.getByText("That's it for today.")).toBeVisible();
		await expect(page.getByText('Your brief for Thursday, January 15.')).toBeVisible();
		expect(api.callsTo('GET', '/v1/me/brief')).toHaveLength(1);
		expect(api.callsTo('GET', '/v1/me/commitments').map((call) => call.search)).toEqual([
			'?state=open'
		]);
	});

	test('👍 and 👎 mark the card and send the reaction', async ({ page, api }) => {
		await gotoApp(page, '/today/brief');

		const up = card(page, 'Today').getByRole('button', { name: 'Helpful', exact: true });
		await up.click();
		await expect(up).toHaveAttribute('aria-pressed', 'true');

		const down = card(page, 'To revisit').getByRole('button', { name: 'Not helpful' });
		await down.click();
		await expect(down).toHaveAttribute('aria-pressed', 'true');

		await expect.poll(() => api.callsTo('POST', FEEDBACK('toRevisit')).length).toBe(1);
		expect(api.callsTo('POST', FEEDBACK('today'))[0].body).toEqual({ action: 'up' });
		expect(api.callsTo('POST', FEEDBACK('toRevisit'))[0].body).toEqual({ action: 'down' });
	});

	test('dismiss hides the card and tells the server', async ({ page, api }) => {
		await gotoApp(page, '/today/brief');

		await page.getByRole('button', { name: 'Dismiss Low tide at 4pm' }).click();

		await expect(card(page, 'Low tide at 4pm')).toBeHidden();
		await expect(cards(page).getByRole('article')).toHaveCount(3);
		await expect(page.getByText("That's it for today.")).toBeVisible();
		await expect.poll(() => api.callsTo('POST', FEEDBACK('other')).length).toBe(1);
		expect(api.callsTo('POST', FEEDBACK('other'))[0].body).toEqual({ action: 'dismiss' });
	});

	test('a refused dismiss brings the card back and says so', async ({ page, api }) => {
		api.override(`POST ${FEEDBACK('today')}`, withStatus(500, { error: 'boom' }));
		await gotoApp(page, '/today/brief');

		await page.getByRole('button', { name: 'Dismiss Today' }).click();

		await expect(toast(page, "Couldn't save that — try again.")).toBeVisible();
		await expect(card(page, 'Today')).toBeVisible();
		await expect(cards(page).getByRole('heading', { level: 2 }).first()).toHaveText('Today');
	});

	test('no brief yet says so', async ({ page, api }) => {
		api.override('GET /v1/me/brief', { brief: null });
		await gotoApp(page, '/today/brief');

		await expect(
			page.getByText('No brief yet today. It arrives after your morning run.')
		).toBeVisible();
		await expect(cards(page)).toBeHidden();
		expect(api.callsTo('GET', '/v1/me/commitments')).toHaveLength(0);
	});
});

test.describe('commitments on the brief', () => {
	test('the open-loops card lists its commitments; Done and Drop patch them', async ({
		page,
		api
	}) => {
		await gotoApp(page, '/today/brief');

		const loops = card(page, 'Open loops').getByRole('list', { name: 'Open loops' });
		await expect(loops.getByRole('listitem')).toHaveCount(2);
		await expect(loops.getByText('Due Jan 16')).toBeVisible();

		const first = loops.getByRole('listitem').filter({ hasText: openCommitments[0].text });
		await first.getByRole('button', { name: 'Done' }).click();
		await expect(first).toBeHidden();
		await expect(toast(page, 'Marked done')).toBeVisible();

		const second = loops.getByRole('listitem').filter({ hasText: openCommitments[1].text });
		await second.getByRole('button', { name: 'Drop' }).click();
		await expect(toast(page, 'Dropped')).toBeVisible();
		// Nothing left open: the card falls back to its own text.
		await expect(card(page, 'Open loops').getByRole('list', { name: 'Open loops' })).toBeHidden();

		const done = api.callsTo('PATCH', `/v1/me/commitments/${openCommitments[0].id}`);
		expect(done).toHaveLength(1);
		expect(done[0].body).toEqual({ state: 'done' });
		const dropped = api.callsTo('PATCH', `/v1/me/commitments/${openCommitments[1].id}`);
		expect(dropped).toHaveLength(1);
		expect(dropped[0].body).toEqual({ state: 'dropped' });
	});

	test('See all shows each state, and a duplicate reopen says why', async ({ page, api }) => {
		api.override(
			`PATCH /v1/me/commitments/${doneCommitments[0].id}`,
			withStatus(409, { error: 'An open commitment with the same text already exists.' })
		);
		await gotoApp(page, '/today/brief');

		await card(page, 'Open loops').getByRole('button', { name: 'See all' }).click();
		const dialog = page.getByRole('dialog');
		await expect(dialog.getByRole('heading', { name: 'Commitments' })).toBeVisible();
		await expect(
			dialog.getByRole('list', { name: 'Open commitments' }).getByRole('listitem')
		).toHaveCount(2);

		const filters = dialog.getByRole('group', { name: 'Show commitments' });
		await expect(filters.getByRole('button', { name: 'Open' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		await filters.getByRole('button', { name: 'Done' }).click();
		const doneList = dialog.getByRole('list', { name: 'Done commitments' });
		const item = doneList.getByRole('listitem').filter({ hasText: doneCommitments[0].text });
		await expect(item).toBeVisible();

		await item.getByRole('button', { name: 'Reopen' }).click();

		await expect(
			toast(page, 'That one is already open — finish or drop the open copy first.')
		).toBeVisible();
		await expect(item).toBeVisible();
		const reopened = api.callsTo('PATCH', `/v1/me/commitments/${doneCommitments[0].id}`);
		expect(reopened).toHaveLength(1);
		expect(reopened[0].body).toEqual({ state: 'open' });
		expect(api.callsTo('GET', '/v1/me/commitments').map((call) => call.search)).toContain(
			'?state=done'
		);
	});
});

test.describe('your brief on home', () => {
	// 09:00 and 14:00 in Los Angeles, on the brief's day.
	const MORNING = new Date('2026-01-15T17:00:00Z');
	const AFTERNOON = new Date('2026-01-15T22:00:00Z');

	test('in the morning the row counts the cards and opens the brief', async ({ page }) => {
		await page.clock.setFixedTime(MORNING);
		await gotoApp(page, '/home');

		const row = page.getByRole('link', { name: /Your brief/ });
		await expect(row).toHaveText(/4 cards/);
		await expect(row).toHaveAttribute('href', '/today/brief');

		await row.click();
		await expect(page).toHaveURL(/\/today\/brief$/);
		await expect(cards(page).getByRole('article')).toHaveCount(4);
	});

	test('no row in the afternoon, and no request for it', async ({ page, api }) => {
		await page.clock.setFixedTime(AFTERNOON);
		await gotoApp(page, '/home');

		await expect(page.getByRole('button', { name: /^Your week:/ })).toBeVisible();
		await expect(page.getByRole('link', { name: /Your brief/ })).toBeHidden();
		expect(api.callsTo('GET', '/v1/me/brief')).toHaveLength(0);
	});

	test('no row when there is no brief today', async ({ page, api }) => {
		api.override('GET /v1/me/brief', { brief: null });
		await page.clock.setFixedTime(MORNING);
		await gotoApp(page, '/home');

		await expect(page.getByRole('button', { name: /^Your week:/ })).toBeVisible();
		await expect.poll(() => api.callsTo('GET', '/v1/me/brief').length).toBe(1);
		await expect(page.getByRole('link', { name: /Your brief/ })).toBeHidden();
	});
});
