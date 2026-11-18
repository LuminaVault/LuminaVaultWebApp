/**
 * Backlog E8.4: a note's properties show above the rendered note, with the
 * frontmatter block hidden. An edit is one PATCH with If-Match of the row's
 * sha256; a 412 says the note changed elsewhere and reloads it. With
 * properties off (the default mock answers 404) there is no panel, and the
 * frontmatter block is still hidden from the rendered note.
 */

import { withStatus, withText } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';

const TEXT = '---\nstatus: Doing\nrating: 4\ntags: [work]\n---\n\n# Plan\n\nShip on Friday\n';
const FILE = {
	id: 'file-1',
	path: 'inbox/plan.md',
	contentType: 'text/markdown',
	sizeBytes: TEXT.length,
	sha256: 'a'.repeat(64),
	createdAt: '2026-11-01T10:00:00Z',
	properties: { rating: 4, status: 'Doing', tags: ['work'] }
};
const TYPES = {
	types: [
		{ name: 'status', type: 'select', options: ['Doing', 'Done'] },
		{ name: 'rating', type: 'number', options: [] },
		{ name: 'tags', type: 'multiselect', options: [] }
	]
};

test.describe('vault properties', () => {
	test.beforeEach(({ api }) => {
		api.override('GET /v1/vault/files', { files: [FILE] });
		api.override('GET /v1/vault/files/inbox/plan.md', withText(TEXT));
	});

	test('off: no panel, and the frontmatter block is not body text', async ({ page }) => {
		await gotoApp(page, '/vault');
		await page.getByRole('button', { name: /inbox\/plan\.md/ }).click();
		await expect(page.getByRole('heading', { name: 'Plan' })).toBeVisible();
		await expect(page.getByTestId('properties-panel')).toHaveCount(0);
		await expect(page.getByText('status: Doing')).toHaveCount(0);
	});

	test('shows properties, hides the block, and edits one with If-Match', async ({ page, api }) => {
		api.override('GET /v1/vault/property-types', TYPES);
		const saved = {
			...FILE,
			sha256: 'b'.repeat(64),
			properties: { ...FILE.properties, status: 'Done' }
		};
		api.override('PATCH /v1/vault/properties', saved);

		await gotoApp(page, '/vault');
		await page.getByRole('button', { name: /inbox\/plan\.md/ }).click();
		const panel = page.getByTestId('properties-panel');
		await expect(panel.getByText('status')).toBeVisible();
		await expect(panel.getByText('Doing')).toBeVisible();
		await expect(panel.getByText('work')).toBeVisible();
		await expect(page.getByText('status: Doing')).toHaveCount(0);
		await expect(page.getByRole('heading', { name: 'Plan' })).toBeVisible();

		await panel.getByRole('button', { name: 'Edit status' }).click();
		await panel.getByRole('combobox', { name: 'status' }).selectOption('Done');
		await expect(panel.getByText('Done')).toBeVisible();

		const patch = api.calls.find((c) => c.method === 'PATCH' && c.path === '/v1/vault/properties');
		expect(patch?.search).toBe('?path=inbox%2Fplan.md');
		expect(patch?.body).toEqual({ set: { status: 'Done' } });
		expect(patch?.headers['if-match']).toBe(`"${FILE.sha256}"`);
	});

	test('edits a number', async ({ page, api }) => {
		api.override('GET /v1/vault/property-types', TYPES);
		api.override('PATCH /v1/vault/properties', {
			...FILE,
			sha256: 'c'.repeat(64),
			properties: { ...FILE.properties, rating: 5 }
		});
		await gotoApp(page, '/vault');
		await page.getByRole('button', { name: /inbox\/plan\.md/ }).click();
		const panel = page.getByTestId('properties-panel');
		await panel.getByRole('button', { name: 'Edit rating' }).click();
		await panel.getByRole('spinbutton', { name: 'rating' }).fill('5');
		await panel.getByRole('spinbutton', { name: 'rating' }).press('Enter');
		await expect(panel.getByRole('button', { name: 'Edit rating' })).toHaveText('5');
		const patch = api.calls.find((c) => c.method === 'PATCH');
		expect(patch?.body).toEqual({ set: { rating: 5 } });
	});

	test('a value of the wrong type is refused before sending', async ({ page, api }) => {
		api.override('GET /v1/vault/property-types', {
			types: [...TYPES.types, { name: 'website', type: 'url', options: [] }]
		});
		await gotoApp(page, '/vault');
		await page.getByRole('button', { name: /inbox\/plan\.md/ }).click();
		const panel = page.getByTestId('properties-panel');
		await panel.getByRole('button', { name: 'Add property' }).click();
		await panel.getByLabel('New property name').fill('website');
		await panel.getByLabel('New property value').fill('not a link');
		await panel.getByRole('button', { name: 'Add', exact: true }).click();
		await expect(panel.getByRole('alert')).toContainText('Enter a full link');
		expect(api.calls.some((c) => c.method === 'PATCH')).toBe(false);
	});

	test('a note changed elsewhere is reported and reloaded', async ({ page, api }) => {
		api.override('GET /v1/vault/property-types', TYPES);
		api.override(
			'PATCH /v1/vault/properties',
			withStatus(412, { error: { message: 'precondition failed' } })
		);
		await gotoApp(page, '/vault');
		await page.getByRole('button', { name: /inbox\/plan\.md/ }).click();
		const panel = page.getByTestId('properties-panel');
		await panel.getByRole('button', { name: 'Remove rating' }).click();
		await expect(panel.getByText(/changed somewhere else/)).toBeVisible();
		const reload = api.calls.filter((c) => c.method === 'GET' && c.path === '/v1/vault/files');
		expect(reload.some((c) => c.search.includes('q=inbox%2Fplan.md'))).toBe(true);
	});
});
