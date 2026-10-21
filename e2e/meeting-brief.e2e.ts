/**
 * The pre-meeting brief on the web: the "Next meeting" card on /today, the
 * `/today?meeting=<id>` dialog (the twin of the push's
 * `luminavault://meeting/<id>`), and the opt-in toggle in notification
 * settings.
 *
 * A brief costs the server an embedding and is rate limited, so every test
 * that loads one also checks it was asked for exactly once.
 */

import type { Page } from '@playwright/test';
import type { ApiMock } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';
import {
	apnsCategories,
	calendarEvent,
	MEETING_ID,
	meetingBrief,
	upcomingCalendarEvents
} from './fixtures/payloads';

test.use({ locale: 'en-US', timezoneId: 'America/Los_Angeles' });

const BRIEF_PATH = `/v1/calendar/events/${MEETING_ID}/brief`;

function card(page: Page) {
	return page.getByRole('region', { name: 'Next meeting' });
}

function toast(page: Page, text: string) {
	return page.locator('[data-sonner-toast]').getByText(text);
}

function briefCalls(api: ApiMock) {
	return api.calls.filter(
		(call) => call.method === 'GET' && /^\/v1\/calendar\/events\/[^/]+\/brief$/.test(call.path)
	);
}

test.describe('next meeting on today', () => {
	test("shows the next timed meeting's brief, past all-day and cancelled events", async ({
		page,
		api
	}) => {
		api.override('GET /v1/calendar/events', () => upcomingCalendarEvents());
		await gotoApp(page, '/today');

		await expect(card(page).getByRole('heading', { name: 'Design review with Ana' })).toBeVisible();
		await expect(card(page).getByText('Room 4')).toBeVisible();
		await expect(card(page).getByText('With Ana Ruiz and ben@example.com')).toBeVisible();
		await expect(card(page).getByText('You mentioned Ana in 2 notes')).toBeVisible();

		const notes = card(page).getByRole('list', { name: 'Notes for Design review with Ana' });
		await expect(notes.getByRole('link')).toHaveText([
			'Ana wants the onboarding flow to drop the second permission screen.',
			'Decided to ship the review queue before the share card.'
		]);
		await expect(notes.getByRole('link').first()).toHaveAttribute(
			'href',
			'/memories?memory=mem-meet-1'
		);

		expect(api.callsTo('GET', '/v1/calendar/events').map((call) => call.search)).toContain(
			'?limit=50'
		);
		expect(briefCalls(api).map((call) => call.path)).toEqual([BRIEF_PATH]);
	});

	test('a memory opens in /memories', async ({ page, api }) => {
		api.override('GET /v1/calendar/events', () => upcomingCalendarEvents());
		await gotoApp(page, '/today');

		await card(page)
			.getByRole('link', { name: 'Decided to ship the review queue before the share card.' })
			.click();
		await expect(page).toHaveURL(/\/memories\?memory=mem-meet-2$/);
	});

	test('is not there without an upcoming meeting, and asks for no brief', async ({ page, api }) => {
		// The default: no synced calendar at all.
		await gotoApp(page, '/today');
		await expect(page.getByRole('heading', { name: 'What I learned this week' })).toBeVisible();
		await expect.poll(() => api.callsTo('GET', '/v1/calendar/events').length).toBeGreaterThan(0);
		await expect(card(page)).toHaveCount(0);
		expect(briefCalls(api)).toEqual([]);
	});

	test('looks no further than 12 hours ahead', async ({ page, api }) => {
		api.override('GET /v1/calendar/events', () => ({
			events: [calendarEvent(MEETING_ID, 13 * 60)]
		}));
		await gotoApp(page, '/today');
		await expect.poll(() => api.callsTo('GET', '/v1/calendar/events').length).toBeGreaterThan(0);
		await expect(card(page)).toHaveCount(0);
		expect(briefCalls(api)).toEqual([]);
	});

	test('is not there when no note matches the meeting', async ({ page, api }) => {
		api.override('GET /v1/calendar/events', () => upcomingCalendarEvents());
		api.override(`GET ${BRIEF_PATH}`, () => meetingBrief([]));
		await gotoApp(page, '/today');

		await expect.poll(() => briefCalls(api).length).toBe(1);
		await expect(page.getByRole('heading', { name: 'What I learned this week' })).toBeVisible();
		await expect(card(page)).toHaveCount(0);
	});
});

test.describe('the meeting deep link', () => {
	test("/today?meeting=<id> opens that meeting's brief, sharing the card's request", async ({
		page,
		api
	}) => {
		api.override('GET /v1/calendar/events', () => upcomingCalendarEvents());
		await gotoApp(page, `/today?meeting=${MEETING_ID}`);

		const dialog = page.getByRole('dialog', { name: 'Design review with Ana' });
		await expect(dialog).toBeVisible();
		await expect(dialog.getByText('You mentioned Ana in 2 notes')).toBeVisible();
		await expect(dialog.getByRole('link')).toHaveCount(2);

		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		await expect(page).toHaveURL(/\/today$/);
		// The card behind it is the same meeting, from the same request.
		await expect(card(page)).toBeVisible();
		expect(briefCalls(api).map((call) => call.path)).toEqual([BRIEF_PATH]);
	});

	test('says so for a meeting that is not in the calendar', async ({ page }) => {
		await gotoApp(page, '/today?meeting=00000000-0000-4000-8000-000000000404');

		const dialog = page.getByRole('dialog', { name: 'Meeting brief' });
		await expect(dialog.getByText("That meeting isn't in your calendar any more.")).toBeVisible();
	});

	test('shows a linked brief even when nothing matches yet', async ({ page, api }) => {
		api.override(`GET ${BRIEF_PATH}`, () => meetingBrief([]));
		await gotoApp(page, `/today?meeting=${MEETING_ID}`);

		const dialog = page.getByRole('dialog', { name: 'Design review with Ana' });
		await expect(dialog.getByText('Nothing in your notes matches this meeting yet')).toBeVisible();
		await expect(dialog.getByRole('link')).toHaveCount(0);
	});
});

test.describe('the meeting-brief opt-in', () => {
	function toggle(page: Page) {
		return page.getByRole('checkbox', { name: 'Meeting briefs' });
	}

	test('is off when the server leaves it out, and saves meetingBriefEnabled', async ({
		page,
		api
	}) => {
		await gotoApp(page, '/settings/notifications');

		await expect(toggle(page)).not.toBeChecked();
		await expect(toggle(page)).toHaveAccessibleDescription(
			"A quiet note on your phone 30 minutes before a meeting, only when you've saved something relevant. Needs the iOS app's calendar sync."
		);

		await toggle(page).check();
		await page.getByRole('button', { name: 'Save preferences' }).click();
		await expect(toast(page, 'Notification preferences saved.')).toBeVisible();

		const [put] = api.callsTo('PUT', '/v1/me/apns-categories');
		expect(put.body).toMatchObject({ ...apnsCategories, meetingBriefEnabled: true });
		await expect(toggle(page)).toBeChecked();
	});

	test('reads an opted-in account as on, and can turn it off', async ({ page, api }) => {
		api.override('GET /v1/me/apns-categories', { ...apnsCategories, meetingBriefEnabled: true });
		await gotoApp(page, '/settings/notifications');

		await expect(toggle(page)).toBeChecked();
		await toggle(page).uncheck();
		await page.getByRole('button', { name: 'Save preferences' }).click();
		await expect(toast(page, 'Notification preferences saved.')).toBeVisible();
		expect(api.callsTo('PUT', '/v1/me/apns-categories')[0].body).toMatchObject({
			meetingBriefEnabled: false
		});
	});
});
