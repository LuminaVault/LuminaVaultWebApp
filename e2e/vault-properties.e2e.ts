/**
 * Backlog E8.4: a note's properties show above the rendered note, with the
 * frontmatter block hidden. An edit is one PATCH with If-Match of the row's
 * sha256; a 412 says the note changed elsewhere and reloads it. With
 * properties off (the default mock answers 404) there is no panel, and the
 * frontmatter block is still hidden from the rendered note.
 */

import type { Page } from '@playwright/test';
import { withStatus, withText, type ApiMock } from './fixtures/api-mock';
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

/** The version the server has after the editor saved. */
const SAVED_SHA = 'd'.repeat(64);

/** Adds a line to the open note in the editor, and closes it with Done. */
async function editAndClose(page: Page, path: string) {
	await page.getByRole('button', { name: `Edit ${path}` }).click();
	await page.getByRole('textbox', { name: `Edit ${path}` }).click();
	await page.keyboard.press('ControlOrMeta+End');
	await page.keyboard.type('One more line');
	await page.getByRole('button', { name: 'Done' }).click();
	await expect(page.getByTestId('properties-panel')).toBeVisible();
}

/** Adds `owner: Ada`, and returns the If-Match it was sent with. */
async function addOwner(page: Page, api: ApiMock) {
	const panel = page.getByTestId('properties-panel');
	await panel.getByRole('button', { name: 'Add property' }).click();
	await panel.getByLabel('New property name').fill('owner');
	await panel.getByLabel('New property value').fill('Ada');
	await panel.getByRole('button', { name: 'Add', exact: true }).click();
	await expect.poll(() => api.callsTo('PATCH', '/v1/vault/properties').length).toBeGreaterThan(0);
	return api.callsTo('PATCH', '/v1/vault/properties').at(-1)?.headers['if-match'];
}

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

	test.describe('after an edit in the editor', () => {
		const OTHER = { ...FILE, id: 'file-2', path: 'inbox/other.md', sha256: 'e'.repeat(64) };

		test.beforeEach(({ api }) => {
			api.override('GET /v1/vault/property-types', TYPES);
			api.override('GET /v1/vault/files', { files: [FILE, OTHER] });
			api.override('GET /v1/vault/files/inbox/other.md', withText(TEXT));
			api.override('PUT /v1/vault/files/inbox/plan.md', {
				path: FILE.path,
				size: TEXT.length,
				contentType: 'text/markdown',
				sha256: SAVED_SHA
			});
			api.override('PATCH /v1/vault/properties', { ...FILE, sha256: 'f'.repeat(64) });
		});

		test('a property is added to the version the editor saved', async ({ page, api }) => {
			await gotoApp(page, '/vault');
			await page.getByRole('button', { name: /inbox\/plan\.md/ }).click();
			await editAndClose(page, FILE.path);
			expect(await addOwner(page, api)).toBe(`"${SAVED_SHA}"`);
		});

		test('and still is after opening another note and coming back', async ({ page, api }) => {
			await gotoApp(page, '/vault');
			await page.getByRole('button', { name: /inbox\/plan\.md/ }).click();
			await editAndClose(page, FILE.path);
			await page.getByRole('button', { name: /inbox\/other\.md/ }).click();
			await expect(page.getByRole('button', { name: `Edit ${OTHER.path}` })).toBeVisible();
			await page.getByRole('button', { name: /inbox\/plan\.md/ }).click();
			await expect(page.getByRole('button', { name: `Edit ${FILE.path}` })).toBeVisible();
			expect(await addOwner(page, api)).toBe(`"${SAVED_SHA}"`);
		});

		test('a second property edit after coming back follows the first', async ({ page, api }) => {
			await gotoApp(page, '/vault');
			await page.getByRole('button', { name: /inbox\/plan\.md/ }).click();
			expect(await addOwner(page, api)).toBe(`"${FILE.sha256}"`);
			await expect(page.getByLabel('New property name')).toHaveCount(0);
			await page.getByRole('button', { name: /inbox\/other\.md/ }).click();
			await expect(page.getByRole('button', { name: `Edit ${OTHER.path}` })).toBeVisible();
			await page.getByRole('button', { name: /inbox\/plan\.md/ }).click();
			await expect(page.getByRole('button', { name: `Edit ${FILE.path}` })).toBeVisible();
			expect(await addOwner(page, api)).toBe(`"${'f'.repeat(64)}"`);
		});

		test('the properties written in the text show after Done', async ({ page, api }) => {
			await gotoApp(page, '/vault');
			await page.getByRole('button', { name: /inbox\/plan\.md/ }).click();
			// What the server reads from the saved text.
			const fresh = {
				...FILE,
				sha256: SAVED_SHA,
				properties: { ...FILE.properties, status: 'Done' }
			};
			await page.getByRole('button', { name: `Edit ${FILE.path}` }).click();
			await page.getByRole('textbox', { name: `Edit ${FILE.path}` }).click();
			await page.keyboard.press('ControlOrMeta+End');
			await page.keyboard.type('One more line');
			api.override('GET /v1/vault/files', { files: [fresh, OTHER] });
			await page.getByRole('button', { name: 'Done' }).click();
			await expect(page.getByRole('button', { name: 'Edit status' })).toHaveText('Done');
		});

		test('a change made elsewhere since is not written over', async ({ page, api }) => {
			await gotoApp(page, '/vault');
			await page.getByRole('button', { name: /inbox\/plan\.md/ }).click();
			// By the time the editor closes, another device has saved a third version.
			const theirs = {
				...FILE,
				sha256: '9'.repeat(64),
				properties: { ...FILE.properties, status: 'Done' }
			};
			api.override('GET /v1/vault/files', { files: [theirs, OTHER] });
			const read = page.waitForResponse((r) => r.url().includes('q=inbox%2Fplan.md'));
			await editAndClose(page, FILE.path);
			await read;
			await expect(page.getByRole('button', { name: 'Edit status' })).toHaveText('Doing');
			expect(await addOwner(page, api)).toBe(`"${SAVED_SHA}"`);
		});

		test('a new note takes a property right after its first edit', async ({ page, api }) => {
			const listed: object[] = [FILE, OTHER];
			const row = (path: string) => ({ ...FILE, id: 'file-new', path, properties: {} });
			let path = '';
			api.override('GET /v1/vault/files', () => ({ files: listed }));
			api.override('POST /v1/vault/files', ({ url }: { url: URL }) => {
				path = url.searchParams.get('path') ?? '';
				const saved = { contentType: 'text/markdown', sha256: '1'.repeat(64) };
				listed.unshift({ ...row(path), ...saved });
				api.override(`GET /v1/vault/files/${path}`, withText('# Untitled\n\n'));
				api.override(`PUT /v1/vault/files/${path}`, {
					path,
					size: 30,
					contentType: 'text/markdown',
					sha256: SAVED_SHA
				});
				return { path, size: 12, ...saved };
			});
			api.override('PATCH /v1/vault/properties', () => ({
				...row(path),
				sha256: 'f'.repeat(64)
			}));

			await gotoApp(page, '/vault');
			await page.getByRole('button', { name: 'New note' }).click();
			const editor = page.getByRole('textbox', { name: /^Edit inbox\/Untitled/ });
			await editor.click();
			await page.keyboard.press('ControlOrMeta+End');
			await page.keyboard.type('One more line');
			await page.getByRole('button', { name: 'Done' }).click();
			expect(await addOwner(page, api)).toBe(`"${SAVED_SHA}"`);
		});
	});
});
