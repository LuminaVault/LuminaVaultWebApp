/**
 * Connecting Muse with a key, from Settings > Connect your AI assistant.
 */

import { expect, gotoApp, test } from './fixtures/app';
import { agentConnectionPreview } from './fixtures/payloads';

const KEYS = '/v1/me/agent-connections';

test('Muse gets a message to send and a key of the kind every app can read', async ({
	page,
	api
}) => {
	api.override(`POST ${KEYS}`, {
		connection: {
			id: 'agent-2',
			name: 'Muse',
			clientKind: 'other',
			tokenPrefix: 'lv_ac_000',
			createdAt: '2026-12-16T00:00:00Z',
			lastUsedAt: null
		},
		token: 'lv_e2e_not_a_key',
		setup: { ...agentConnectionPreview, kind: 'other' }
	});

	await gotoApp(page, '/settings/agent-connections');
	await page.getByText('Show the steps').click();
	await expect(page.getByText(`streamable HTTP at ${agentConnectionPreview.url}`)).toBeVisible();

	await page.getByRole('button', { name: 'Fill in the form below' }).click();
	await expect(page.getByLabel('Name')).toHaveValue('Muse');
	await expect(page.getByLabel('Name')).toBeFocused();
	await expect(page.getByLabel('Client')).toHaveValue('other');

	await page.getByRole('button', { name: 'Create connection' }).click();
	await expect(page.getByText('lv_e2e_not_a_key')).toBeVisible();
	expect(api.callsTo('POST', KEYS).map((call) => call.body)).toEqual([
		{ name: 'Muse', clientKind: 'other', allowPersonalData: false, access: 'read' }
	]);
});

test('the page says what an assistant can do and links to the full guide', async ({ page }) => {
	await gotoApp(page, '/settings/agent-connections');
	await expect(page.getByText('What can it do?')).toBeVisible();
	await expect(page.getByText('“Which notes did I change this week?”')).toBeVisible();
	await expect(page.getByRole('link', { name: 'Full guide' })).toHaveAttribute('href', '/connect');
});
