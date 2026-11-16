/**
 * Backlog E5.3: typing `[[` in the note editor suggests notes; typing `#`
 * after a note's name suggests its headings. Accepting writes the link.
 */

import { withText } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';

const PLAN = {
	id: 'file-plan',
	path: 'inbox/plan.md',
	contentType: 'text/markdown',
	sizeBytes: 20,
	sha256: 'b'.repeat(64),
	createdAt: '2026-11-16T08:00:00Z'
};
const ROADMAP = { ...PLAN, id: 'file-roadmap', path: 'work/roadmap.md' };
const PHOTO = { ...PLAN, id: 'file-photo', path: 'inbox/roadmap.jpg', contentType: 'image/jpeg' };

const BODY = '# Roadmap\n\n## Goals\n\n```\n# not a heading\n```\n\n## Risks\n';

async function openEditor(page: import('@playwright/test').Page) {
	await gotoApp(page, '/vault');
	await page.getByText(PLAN.path).first().click();
	await page.getByRole('button', { name: `Edit ${PLAN.path}` }).click();
	const editor = page.getByRole('textbox', { name: `Edit ${PLAN.path}` });
	await expect(editor).toBeVisible();
	await editor.click();
	await page.keyboard.press('ControlOrMeta+End');
	return editor;
}

test.describe('vault [[ link suggestions', () => {
	test.beforeEach(({ api }) => {
		api.override('GET /v1/vault/files', { files: [PLAN, ROADMAP, PHOTO], limit: 50 });
		// Overrides match the exact path, not the `:path*` pattern.
		api.override(`GET /v1/vault/files/${PLAN.path}`, withText('# Plan\n'));
		api.override(`GET /v1/vault/files/${ROADMAP.path}`, withText(BODY));
	});

	test('[[ suggests notes and Enter writes the link', async ({ page, api }) => {
		const editor = await openEditor(page);
		await page.keyboard.type('\nSee [[road');

		const list = page.getByRole('listbox', { name: 'Link to a note' });
		await expect(list.getByRole('option')).toHaveCount(1);
		await expect(list.getByRole('option').first()).toContainText('roadmap');
		await expect(list.getByRole('option').first()).toContainText('work');

		await page.keyboard.press('Enter');
		await expect(list).toHaveCount(0);
		await expect(editor).toContainText('See [[roadmap]]');

		const search = api.calls.find(
			(c) =>
				c.method === 'GET' &&
				c.path === '/v1/vault/files' &&
				new URLSearchParams(c.search).get('q') === 'road'
		);
		expect(search, 'the note list should be searched with q').toBeTruthy();
	});

	test('# after a note name suggests its headings, outside code', async ({ page }) => {
		const editor = await openEditor(page);
		await page.keyboard.type('\n[[roadmap#');

		const list = page.getByRole('listbox', { name: 'Link to a note' });
		await expect(list.getByRole('option')).toHaveText(['Roadmap', 'Goals', 'Risks']);

		await page.keyboard.type('ri');
		await expect(list.getByRole('option')).toHaveText(['Risks']);
		await page.keyboard.press('Tab');
		await expect(editor).toContainText('[[roadmap#Risks]]');
	});

	test('Escape closes the list and Enter then makes a new line', async ({ page }) => {
		const editor = await openEditor(page);
		await page.keyboard.type('\n[[road');
		const list = page.getByRole('listbox', { name: 'Link to a note' });
		await expect(list.getByRole('option')).toHaveCount(1);

		await page.keyboard.press('Escape');
		await expect(list).toHaveCount(0);
		await page.keyboard.press('Enter');
		await page.keyboard.type('next');
		await expect(editor).toContainText('[[road');
		await expect(editor).not.toContainText('[[roadmap]]');
	});

	test('arrow keys move the choice and a click accepts it', async ({ page, api }) => {
		api.override('GET /v1/vault/files', {
			files: [PLAN, ROADMAP, { ...PLAN, id: 'file-r2', path: 'work/research.md' }],
			limit: 50
		});
		const editor = await openEditor(page);
		await page.keyboard.type('\n[[r');
		const options = page.getByRole('listbox', { name: 'Link to a note' }).getByRole('option');
		await expect(options).toHaveCount(2);
		await expect(options.first()).toHaveAttribute('aria-selected', 'true');
		await page.keyboard.press('ArrowDown');
		await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');

		await options.first().click();
		await expect(editor).toContainText('[[research]]');
	});
});
