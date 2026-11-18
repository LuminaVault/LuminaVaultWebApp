/**
 * Backlog E5.2: edit a note on the web. Saves are `PUT /v1/vault/files/{path}`,
 * in place at any depth, and carry `If-Match` (E5.1); a 412 means another
 * device saved first, and the user chooses what to keep.
 */

import type { Request } from '@playwright/test';
import { withStatus } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';

const PLAN = {
	id: 'file-plan',
	path: 'inbox/plan.md',
	contentType: 'text/markdown',
	sizeBytes: 20,
	sha256: 'b'.repeat(64),
	createdAt: '2026-11-16T08:00:00Z'
};

const ADA = {
	...PLAN,
	id: 'file-ada',
	path: 'lore/people/ada.md',
	spaceId: 'space-lore'
};

function saves(page: import('@playwright/test').Page): Request[] {
	const seen: Request[] = [];
	page.on('request', (request) => {
		const url = new URL(request.url());
		if (request.method() === 'PUT' && url.pathname.startsWith('/v1/vault/files/')) {
			seen.push(request);
		}
	});
	return seen;
}

test.describe('vault note editor', () => {
	test('a note deep in an imported folder is edited and saved in place', async ({ page, api }) => {
		api.override('GET /v1/vault/files', { files: [ADA], limit: 100 });
		const sent = saves(page);
		await gotoApp(page, '/vault');
		await page.getByText(ADA.path).first().click();
		await page.getByRole('button', { name: `Edit ${ADA.path}` }).click();
		const editor = page.getByRole('textbox', { name: `Edit ${ADA.path}` });
		await editor.click();
		await page.keyboard.press('ControlOrMeta+End');
		await page.keyboard.type('\nFlies for the houses.');
		await page.keyboard.press('ControlOrMeta+s');

		await expect(page.getByTestId('editor-status')).toHaveText('Saved');
		const save = new URL(sent.at(-1)!.url());
		expect(save.pathname).toBe('/v1/vault/files/lore/people/ada.md');
		expect(save.searchParams.get('note')).toBe('true');
		expect(api.callsTo('POST', '/v1/vault/files'), 'never a second copy').toHaveLength(0);
	});

	test('an image has no Edit button', async ({ page, api }) => {
		const image = { ...PLAN, id: 'file-map', path: 'lore/map.png', contentType: 'image/png' };
		api.override('GET /v1/vault/files', { files: [image], limit: 100 });
		await gotoApp(page, '/vault');
		await page.getByText(image.path).first().click();
		await expect(page.getByRole('button', { name: `Move ${image.path} to Trash` })).toBeVisible();
		await expect(page.getByRole('button', { name: `Edit ${image.path}` })).toHaveCount(0);
	});

	test('edits and saves with If-Match', async ({ page, api }) => {
		api.override('GET /v1/vault/files', { files: [PLAN], limit: 100 });
		const sent = saves(page);
		await gotoApp(page, '/vault');
		await page.getByText(PLAN.path).first().click();
		await page.getByRole('button', { name: `Edit ${PLAN.path}` }).click();

		const editor = page.getByRole('textbox', { name: `Edit ${PLAN.path}` });
		await expect(editor).toBeVisible();
		await editor.click();
		await page.keyboard.press('ControlOrMeta+End');
		await page.keyboard.type('\nAdded on the web');
		await page.keyboard.press('ControlOrMeta+s');

		await expect(page.getByTestId('editor-status')).toHaveText('Saved');
		const save = sent.at(-1);
		expect(save?.postData()).toContain('Added on the web');
		expect(save?.headers()['if-match']).toMatch(/^"[0-9a-f]{64}"$/);
		expect(new URL(save!.url()).searchParams.get('note')).toBe('true');
	});

	test('a conflict offers keep mine, which saves without If-Match', async ({ page, api }) => {
		api.override('GET /v1/vault/files', { files: [PLAN], limit: 100 });
		api.override(
			`PUT /v1/vault/files/${PLAN.path}`,
			withStatus(412, { error: { message: 'the file changed since you opened it' } })
		);
		const sent = saves(page);
		await gotoApp(page, '/vault');
		await page.getByText(PLAN.path).first().click();
		await page.getByRole('button', { name: `Edit ${PLAN.path}` }).click();
		const editor = page.getByRole('textbox', { name: `Edit ${PLAN.path}` });
		await editor.click();
		await page.keyboard.type('stale edit ');
		await page.keyboard.press('ControlOrMeta+s');

		await expect(page.getByRole('alert')).toContainText('Someone saved this note');
		await expect(page.getByTestId('editor-status')).toHaveText('Changed somewhere else');

		api.override(`PUT /v1/vault/files/${PLAN.path}`, {
			path: PLAN.path,
			size: 30,
			contentType: 'text/markdown',
			sha256: 'c'.repeat(64)
		});
		await page.getByRole('button', { name: 'Keep mine' }).click();
		await expect(page.getByTestId('editor-status')).toHaveText('Saved');
		expect(sent.at(-1)?.headers()['if-match']).toBeUndefined();
	});
});
