/**
 * Muse stage C in the browser: proactive captions on a loaded thread, the
 * standing-task card from a real send, and the two data-source rows in
 * Settings → Connections (Gmail, kept location).
 *
 * The caption copy, cron sentences and confirmation wording are unit-tested
 * (`proactive.test.ts`, `cron-text.test.ts`, `standing-task.test.ts`); this
 * file checks the wiring — that the wire fields reach the bubble, that a send
 * really probes `/v1/jobs/detect`, and that Confirm posts the job and puts
 * Hermie's reply in the thread.
 *
 * Set `MUSE_SHOTS=<dir>` to also write the review screenshots (dark and
 * light, 390 and 1280 wide).
 */
import type { Page, Route } from '@playwright/test';
import { expect, gotoApp, test, type ThemeMode } from './fixtures/app';
import { withStatus } from './fixtures/api-mock';
import { chatInbox } from './fixtures/payloads';

const SHOTS = process.env.MUSE_SHOTS;

/* Briefings are captioned with the message's local time, so pin the zone. */
test.use({ timezoneId: 'Europe/Lisbon' });

const hermieThread = {
	conversation: { id: 'conv-1', title: 'Hermie', createdAt: '2026-09-22T06:00:00Z' },
	messages: [
		{
			id: 'p1',
			role: 'assistant',
			origin: 'proactive',
			sourceLabel: 'daily-brief',
			createdAt: '2026-09-23T06:00:00Z',
			content:
				'Good morning. **Three things today:** the migration review at 10:00, a reply owed to Marta, and dry weather until Friday.'
		},
		{
			id: 'p2',
			role: 'assistant',
			origin: 'proactive',
			sourceLabel: 'job-dry-spell',
			createdAt: '2026-09-23T06:05:00Z',
			content: 'Five dry days in a row from Thursday — a good week to water the tomatoes.'
		},
		{
			id: 'u1',
			role: 'user',
			content: 'Thanks. Anything from the inbox?',
			createdAt: '2026-09-23T08:30:00Z'
		},
		{
			id: 'r1',
			role: 'assistant',
			origin: 'reply',
			sourceLabel: null,
			content: 'Two threads need a look: the contract from Marta and a calendar change.',
			createdAt: '2026-09-23T08:30:00Z'
		}
	]
};

const weatherProposal = {
	isJob: true,
	title: 'Dry spell alert',
	cron: '0 7 * * *',
	scheduleHuman: 'Every day at 7:00 AM',
	domain: 'life',
	spec: 'Check the weather forecast each morning; alert me when there are 5 consecutive dry days.'
};

function fulfillSse(route: Route, frames: unknown[]): Promise<void> {
	return route.fulfill({
		status: 200,
		headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store' },
		body: frames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join('')
	});
}

async function answer(page: Page, text: string): Promise<void> {
	await page.route('**/v1/conversations/conv-1/messages/stream', (route) =>
		fulfillSse(route, [
			{ type: 'token', payload: text },
			{ type: 'done', payload: null }
		])
	);
}

async function send(page: Page, text: string): Promise<void> {
	const composer = page.getByPlaceholder('Ask Lumina anything…');
	await composer.fill(text);
	await composer.press('Enter');
}

const captions = (page: Page) => page.getByTestId('proactive-caption');
const card = (page: Page) => page.getByTestId('job-proposal-card');

test.describe('Proactive messages', () => {
	test.beforeEach(async ({ api }) => {
		api.override('GET /v1/chat/inbox', {
			items: [{ ...chatInbox.items[0], title: 'Hermie', preview: 'Five dry days in a row…' }]
		});
		api.override('GET /v1/conversations/conv-1', hermieThread);
		api.override('GET /v1/hermes/artifacts', { artifacts: [] });
	});

	test('captions proactive bubbles and leaves replies alone', async ({ page }) => {
		await gotoApp(page, '/chat/conv-1');

		await expect(captions(page)).toHaveText(['Briefing · 07:00', 'Standing task']);
		await expect(captions(page).first()).toHaveCSS('text-transform', 'uppercase');
		await expect(captions(page).first()).toHaveCSS('font-size', '11px');
		await expect(page.getByText('Two threads need a look')).toBeVisible();
	});
});

test.describe('Standing-task card', () => {
	test.beforeEach(async ({ api }) => {
		api.override('GET /v1/chat/inbox', { items: [chatInbox.items[0]] });
		api.override('GET /v1/conversations/conv-1', {
			conversation: { id: 'conv-1', title: 'conv-1', createdAt: '2026-09-23T08:00:00Z' },
			messages: [{ id: 'm1', role: 'user', content: 'Earlier question' }]
		});
		api.override('GET /v1/hermes/artifacts', { artifacts: [] });
	});

	test('offers a recurring request as a job and confirms it', async ({ page, api }) => {
		const detected: unknown[] = [];
		const created: unknown[] = [];
		api.override('POST /v1/jobs/detect', ({ body }: { body: Record<string, unknown> }) => {
			detected.push(body);
			return weatherProposal;
		});
		api.override('POST /v1/jobs', ({ body }: { body: Record<string, unknown> }) => {
			created.push(body);
			return { id: 'skill-1', source: 'vault', name: 'job-dry-spell' };
		});
		await answer(page, 'I can keep an eye on that for you.');
		await gotoApp(page, '/chat/conv-1');

		const request = 'Check the weather every morning and tell me when 5 dry days are coming';
		await send(page, request);

		await expect(card(page)).toBeVisible();
		await expect(card(page).getByText('Standing task')).toBeVisible();
		await expect(card(page).getByRole('heading', { name: 'Dry spell alert' })).toBeVisible();
		await expect(card(page).getByText('Every day at 7:00')).toBeVisible();
		expect(detected).toEqual([{ text: request }]);

		await card(page).getByRole('button', { name: 'Confirm' }).click();

		const reply = page.getByText(
			"Got it — I'll watch dry spell and ping you when there are 5 consecutive dry days."
		);
		await expect(reply).toBeVisible();
		await expect(card(page)).toHaveCount(0);
		await expect(captions(page)).toHaveText(['Standing task']);
		// The job links back to the chat it was proposed in.
		expect(created).toEqual([
			{
				title: 'Dry spell alert',
				cron: '0 7 * * *',
				domain: 'life',
				spec: weatherProposal.spec,
				conversationId: 'conv-1'
			}
		]);
	});

	test('puts the card away on Not now without creating anything', async ({ page, api }) => {
		api.override('POST /v1/jobs/detect', weatherProposal);
		await answer(page, 'Sure.');
		await gotoApp(page, '/chat/conv-1');
		await send(page, 'Check the weather every morning');

		await card(page).getByRole('button', { name: 'Not now' }).click();
		await expect(card(page)).toHaveCount(0);
		expect(api.callsTo('POST', '/v1/jobs')).toEqual([]);
	});

	test('keeps the card and says why when the job cannot be created', async ({ page, api }) => {
		api.override('POST /v1/jobs/detect', weatherProposal);
		api.override('POST /v1/jobs', withStatus(500, { error: true, reason: 'scheduler down' }));
		await answer(page, 'Sure.');
		await gotoApp(page, '/chat/conv-1');
		await send(page, 'Check the weather every morning');

		await card(page).getByRole('button', { name: 'Confirm' }).click();
		await expect(card(page).getByRole('alert')).toBeVisible();
		await expect(card(page).getByRole('button', { name: 'Confirm' })).toBeEnabled();
	});

	test('offers nothing for an ordinary question', async ({ page, api }) => {
		await answer(page, 'Lima.');
		await gotoApp(page, '/chat/conv-1');
		await send(page, 'What is the capital of Peru?');

		await expect(page.getByText('Lima.').first()).toBeVisible();
		await expect.poll(() => api.callsTo('POST', '/v1/jobs/detect').length).toBe(1);
		await expect(card(page)).toHaveCount(0);
	});
});

test.describe('Settings → Connections data sources', () => {
	const gmailSection = (page: Page) =>
		page.locator('section').filter({ has: page.getByRole('heading', { name: 'Gmail' }) });
	const locationSection = (page: Page) =>
		page.locator('section').filter({
			has: page.getByRole('heading', { name: 'Location for scheduled tasks' })
		});

	test('connects Gmail through Google and back to this page', async ({ page, api }) => {
		api.override('POST /v1/mail/gmail/connect', {
			authorizeURL: 'https://accounts.google.com/o/oauth2/v2/auth?scope=gmail.readonly'
		});
		await page.route('https://accounts.google.com/**', (route) =>
			route.fulfill({ status: 200, contentType: 'text/html', body: '<p>Google consent</p>' })
		);
		await gotoApp(page, '/settings/connections');

		const gmail = gmailSection(page);
		await expect(gmail.getByText('Not connected.')).toBeVisible();
		await expect(
			gmail.getByText('Lumina reads sender, subject and a snippet; never message bodies.', {
				exact: false
			})
		).toBeVisible();
		await gmail.getByRole('button', { name: 'Connect Gmail' }).click();

		await page.waitForURL(/accounts\.google\.com/);
		const [call] = api.callsTo('POST', '/v1/mail/gmail/connect');
		const returnTo = new URLSearchParams(call.search).get('returnTo') ?? '';
		expect(new URL(returnTo).pathname).toBe('/settings/connections');
		expect(new URL(returnTo).searchParams.get('google')).toBe('gmail');
	});

	test('reads a Gmail return, then disconnects keeping Calendar', async ({ page, api }) => {
		let connected = true;
		api.override('GET /v1/mail/gmail/status', () => ({
			connected,
			needsReauth: false,
			accountEmail: connected ? 'ada@example.com' : null,
			calendarConnected: true
		}));
		api.override('POST /v1/mail/gmail/disconnect', () => {
			connected = false;
			return withStatus(204);
		});
		await gotoApp(page, '/settings/connections?google=gmail&status=ok');

		await expect(page.getByText('Gmail connected.')).toBeVisible();
		await expect(page).toHaveURL(/\/settings\/connections$/);
		// Calendar's own return handler must not have claimed Gmail's ok.
		await expect(page.getByText('Google Calendar connected.', { exact: true })).toHaveCount(0);

		const gmail = gmailSection(page);
		await expect(gmail.getByText('Connected as ada@example.com')).toBeVisible();
		await expect(gmail.getByText('Disconnecting keeps Google Calendar connected.')).toBeVisible();
		await gmail.getByRole('button', { name: 'Disconnect' }).click();
		await expect(gmail.getByText('Not connected.')).toBeVisible();
		expect(api.callsTo('POST', '/v1/mail/gmail/disconnect')).toHaveLength(1);
	});

	test('explains a declined Gmail consent', async ({ page }) => {
		await gotoApp(page, '/settings/connections?google=gmail&status=error&reason=access_denied');
		await expect(
			page.getByText('You declined access in Google, so Gmail was not connected.')
		).toBeVisible();
	});

	test('shows the kept location and forgets it', async ({ page, api }) => {
		api.override('GET /v1/me/location', {
			cached: true,
			place: 'Lisbon, Portugal',
			latitude: 38.72,
			longitude: -9.14,
			capturedAt: new Date(Date.now() - 3 * 3_600_000).toISOString()
		});
		api.override('DELETE /v1/me/location', withStatus(204));
		await gotoApp(page, '/settings/connections');

		const location = locationSection(page);
		await expect(location.getByText('Lisbon, Portugal')).toBeVisible();
		await expect(location.getByText('Captured 3 hours ago')).toBeVisible();
		await location.getByRole('button', { name: 'Forget location' }).click();

		await expect(location.getByText('No location kept.')).toBeVisible();
		expect(api.callsTo('DELETE', '/v1/me/location')).toHaveLength(1);
	});
});

/* ------------------------------------------------------- review shots --- */

const THEMES: ThemeMode[] = ['dark', 'light'];
const WIDTHS = [
	{ width: 390, height: 844 },
	{ width: 1280, height: 800 }
];

for (const theme of THEMES) {
	test.describe(`Stage C review shots (${theme})`, () => {
		test.skip(!SHOTS, 'Set MUSE_SHOTS=<dir> to write review screenshots.');
		test.use({ themeMode: theme });

		for (const size of WIDTHS) {
			const tag = `${theme}-${size.width}`;

			test(`shots at ${size.width}`, async ({ page, api }) => {
				await page.setViewportSize(size);
				api.override('GET /v1/chat/inbox', {
					items: [{ ...chatInbox.items[0], title: 'Hermie', preview: 'Five dry days…' }]
				});
				api.override('GET /v1/hermes/artifacts', { artifacts: [] });
				api.override('GET /v1/conversations/conv-1', hermieThread);
				api.override('POST /v1/jobs/detect', weatherProposal);
				api.override('POST /v1/jobs', { id: 'skill-1', source: 'vault', name: 'job-dry-spell' });
				api.override('GET /v1/mail/gmail/status', {
					connected: true,
					needsReauth: false,
					accountEmail: 'ada@example.com',
					calendarConnected: true
				});
				api.override('GET /v1/me/location', {
					cached: true,
					place: 'Lisbon, Portugal',
					latitude: 38.72,
					longitude: -9.14,
					capturedAt: new Date(Date.now() - 3 * 3_600_000).toISOString()
				});

				// Proactive captions on the Hermie thread.
				await gotoApp(page, '/chat/conv-1');
				await expect(captions(page)).toHaveCount(2);
				await page.waitForTimeout(800);
				await page.screenshot({ path: `${SHOTS}/proactive-caption-${tag}.png` });

				// The standing-task card after a send.
				await answer(page, 'I can keep an eye on that for you.');
				await send(page, 'Check the weather every morning and tell me when 5 dry days are coming');
				await expect(card(page)).toBeVisible();
				await page.waitForTimeout(800);
				await page.screenshot({ path: `${SHOTS}/proposal-card-${tag}.png` });

				await card(page).getByRole('button', { name: 'Confirm' }).click();
				await expect(page.getByText(/Got it — I'll watch dry spell/)).toBeVisible();
				await page.waitForTimeout(800);
				await page.screenshot({ path: `${SHOTS}/proposal-confirmed-${tag}.png` });

				// Settings rows.
				await gotoApp(page, '/settings/connections');
				const gmail = page
					.locator('section')
					.filter({ has: page.getByRole('heading', { name: 'Gmail' }) });
				await expect(gmail.getByText('Connected as ada@example.com')).toBeVisible();
				await gmail.evaluate((el) => el.scrollIntoView({ block: 'center' }));
				await page.waitForTimeout(300);
				await page.screenshot({ path: `${SHOTS}/gmail-row-${tag}.png` });

				const location = page.locator('section').filter({
					has: page.getByRole('heading', { name: 'Location for scheduled tasks' })
				});
				await expect(location.getByText('Lisbon, Portugal')).toBeVisible();
				await location.evaluate((el) => el.scrollIntoView({ block: 'center' }));
				await page.waitForTimeout(300);
				await page.screenshot({ path: `${SHOTS}/location-row-${tag}.png` });
			});
		}
	});
}
