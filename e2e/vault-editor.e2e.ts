/**
 * Backlog E5.2: edit a note on the web. Saves are `PUT /v1/vault/files/{path}`,
 * in place at any depth, and carry `If-Match` (E5.1); a 412 means another
 * device saved first, and the user chooses what to keep.
 */

import { createHash } from 'node:crypto';
import type { Page, Request } from '@playwright/test';
import { withStatus, withText, type ApiMock } from './fixtures/api-mock';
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

const MINE_BASE = 'first line\nsecond line';
/** What another device saved while this editor was open. */
const THEIRS = 'first line\ntheir line\nsecond line';
const SAVED = { path: PLAN.path, size: 30, contentType: 'text/markdown', sha256: 'c'.repeat(64) };

function sha256(text: string): string {
	return createHash('sha256').update(text).digest('hex');
}

/** Every script fetched, and whether it is the merge view's code. */
function mergeScripts(page: Page): { merge: Promise<boolean> }[] {
	const scripts: { merge: Promise<boolean> }[] = [];
	page.on('response', (response) => {
		if (!new URL(response.url()).pathname.endsWith('.js')) return;
		scripts.push({
			merge: response.text().then(
				(body) => body.includes('cm-deletedChunk'),
				() => false
			)
		});
	});
	return scripts;
}

/**
 * The editor open on PLAN, with the cursor at the start, while the server
 * already holds THEIRS: the next save is refused with 412.
 */
async function openStaleEditor(page: Page, api: ApiMock, files = [PLAN]) {
	api.override('GET /v1/vault/files', { files, limit: 100 });
	api.override(`GET /v1/vault/files/${PLAN.path}`, withText(MINE_BASE));
	api.override(
		`PUT /v1/vault/files/${PLAN.path}`,
		withStatus(412, { error: { message: 'the file changed since you opened it' } })
	);
	await gotoApp(page, '/vault');
	await page.getByText(PLAN.path).first().click();
	await page.getByRole('button', { name: `Edit ${PLAN.path}` }).click();
	const editor = page.getByRole('textbox', { name: `Edit ${PLAN.path}` });
	await editor.click();
	await page.keyboard.press('ControlOrMeta+Home');
	await page.waitForLoadState('networkidle');
	api.override(`GET /v1/vault/files/${PLAN.path}`, withText(THEIRS));
	return editor;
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

	test('a conflict shows their version; keep mine saves over that version', async ({
		page,
		api
	}) => {
		const sent = saves(page);
		const scripts = mergeScripts(page);
		const editor = await openStaleEditor(page, api);
		const before = scripts.length;
		await page.keyboard.type('stale edit ');
		await page.keyboard.press('ControlOrMeta+s');

		await expect(page.getByRole('alert')).toContainText('Someone saved this note');
		await expect(page.getByTestId('editor-status')).toHaveText('Changed somewhere else');
		// Both versions are on screen: theirs above, struck from this one.
		await expect(editor.locator('.cm-deletedChunk')).toContainText('their line');
		await expect(editor).toContainText('stale edit');

		// The merge view is a chunk of its own, fetched only now.
		const isMerge = await Promise.all(scripts.map((script) => script.merge));
		expect(isMerge.slice(0, before), 'not fetched with the editor').not.toContain(true);
		expect(isMerge.slice(before), 'fetched on the conflict').toContain(true);

		api.override(`PUT /v1/vault/files/${PLAN.path}`, SAVED);
		await page.getByRole('button', { name: 'Keep mine' }).first().click();
		await expect(page.getByTestId('editor-status')).toHaveText('Saved');
		expect(sent.at(-1)?.postData()).toContain('stale edit');
		expect(sent.at(-1)?.headers()['if-match'], 'checked against the version shown').toBe(
			`"${sha256(THEIRS)}"`
		);
		await expect(page.getByRole('alert')).toHaveCount(0);
		await expect(editor.locator('.cm-deletedChunk')).toHaveCount(0);
	});

	test('take theirs loads their text, and undo brings mine back', async ({ page, api }) => {
		const sent = saves(page);
		const editor = await openStaleEditor(page, api);
		await page.keyboard.type('stale edit ');
		await page.keyboard.press('ControlOrMeta+s');
		await expect(editor.locator('.cm-deletedChunk')).toContainText('their line');
		const refused = sent.length;

		await page.getByRole('button', { name: 'Take theirs' }).first().click();
		await expect(page.getByTestId('editor-status')).toHaveText('Saved');
		await expect(editor).toContainText('their line');
		await expect(editor).not.toContainText('stale edit');
		expect(sent, 'nothing to save: the editor now holds what the server has').toHaveLength(refused);

		api.override(`PUT /v1/vault/files/${PLAN.path}`, SAVED);
		await editor.click();
		await page.keyboard.press('ControlOrMeta+z');
		await expect(editor).toContainText('stale edit');
	});

	test('a merge made by hand is saved against their version', async ({ page, api }) => {
		const sent = saves(page);
		const editor = await openStaleEditor(page, api);
		await page.keyboard.type('stale edit ');
		await page.keyboard.press('ControlOrMeta+s');
		await expect(editor.locator('.cm-deletedChunk')).toContainText('their line');

		// Their side of the one change, then a line of this side on top.
		await editor.getByRole('button', { name: 'Take theirs' }).click();
		await expect(editor).not.toContainText('stale edit');
		await page.keyboard.press('ControlOrMeta+End');
		await page.keyboard.type('\nand mine');
		await expect(page.getByTestId('editor-status'), 'no autosave mid-conflict').toHaveText(
			'Changed somewhere else'
		);

		api.override(`PUT /v1/vault/files/${PLAN.path}`, SAVED);
		await page.getByRole('button', { name: 'Save merged' }).click();
		await expect(page.getByTestId('editor-status')).toHaveText('Saved');
		expect(sent.at(-1)?.postData()).toBe(`${THEIRS}\nand mine`);
		expect(sent.at(-1)?.headers()['if-match']).toBe(`"${sha256(THEIRS)}"`);
	});

	test('their version changing again mid-merge is caught, not replaced', async ({ page, api }) => {
		const sent = saves(page);
		const editor = await openStaleEditor(page, api);
		await page.keyboard.type('stale edit ');
		await page.keyboard.press('ControlOrMeta+s');
		await expect(editor.locator('.cm-deletedChunk')).toContainText('their line');

		const NEWER = `${THEIRS}\nand a third save`;
		api.override(`GET /v1/vault/files/${PLAN.path}`, withText(NEWER));
		await page.getByRole('button', { name: 'Keep mine' }).first().click();
		await expect(editor.locator('.cm-deletedChunk')).toContainText('and a third save');
		await expect(editor).toContainText('stale edit');

		api.override(`PUT /v1/vault/files/${PLAN.path}`, SAVED);
		await page.getByRole('button', { name: 'Keep mine' }).first().click();
		await expect(page.getByTestId('editor-status')).toHaveText('Saved');
		expect(sent.at(-1)?.headers()['if-match']).toBe(`"${sha256(NEWER)}"`);
	});

	test('when their version cannot be loaded, keep mine still saves', async ({ page, api }) => {
		const sent = saves(page);
		await openStaleEditor(page, api);
		api.override(`GET /v1/vault/files/${PLAN.path}`, withStatus(500, { error: { message: 'x' } }));
		await page.keyboard.type('stale edit ');
		await page.keyboard.press('ControlOrMeta+s');

		await expect(page.getByRole('alert')).toContainText('could not be loaded');
		await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
		api.override(`PUT /v1/vault/files/${PLAN.path}`, SAVED);
		await page.getByRole('button', { name: 'Keep mine' }).click();
		await expect(page.getByTestId('editor-status')).toHaveText('Saved');
		expect(sent.at(-1)?.headers()['if-match']).toBeUndefined();
	});

	test('switching notes with unsaved text saves it to the note it was typed in', async ({
		page,
		api
	}) => {
		api.override('GET /v1/vault/files', { files: [PLAN, ADA], limit: 100 });
		const sent = saves(page);
		await gotoApp(page, '/vault');
		await page.getByText(PLAN.path).first().click();
		await page.getByRole('button', { name: `Edit ${PLAN.path}` }).click();
		await page.getByRole('textbox', { name: `Edit ${PLAN.path}` }).click();
		await page.keyboard.type('typed in plan ');
		await page.getByText(ADA.path).first().click();
		await expect.poll(() => sent.length).toBe(1);
		expect(new URL(sent[0].url()).pathname).toBe(`/v1/vault/files/${PLAN.path}`);
		expect(sent[0].postData()).toContain('typed in plan');
	});

	test('leaving mid-conflict keeps my version as a note of its own', async ({ page, api }) => {
		const sent = saves(page);
		const editor = await openStaleEditor(page, api, [PLAN, ADA]);
		await page.keyboard.type('stale edit ');
		await page.keyboard.press('ControlOrMeta+s');
		await expect(editor.locator('.cm-deletedChunk')).toContainText('their line');
		const refused = sent.length;

		await page.getByText(ADA.path).first().click();
		await expect(
			page.getByText(/Your unsaved version of inbox\/plan\.md was kept as/)
		).toBeVisible();
		const copies = api.callsTo('POST', '/v1/vault/files');
		expect(copies).toHaveLength(1);
		expect(new URLSearchParams(copies[0].search).get('path')).toMatch(
			/^inbox\/plan-conflict-\d{8}-\d{6}\.md$/
		);
		expect(sent, 'their version is not replaced').toHaveLength(refused);
	});

	test('a save on the way out that meets a newer version keeps mine as a note of its own', async ({
		page,
		api
	}) => {
		const sent = saves(page);
		await openStaleEditor(page, api, [PLAN, ADA]);
		await page.keyboard.type('typed then left ');

		// No conflict is open yet: the 412 arrives for the save made on leaving.
		await page.getByText(ADA.path).first().click();
		await expect.poll(() => sent.length).toBe(1);
		expect(new URL(sent[0].url()).pathname, 'saved to the note it was typed in').toBe(
			`/v1/vault/files/${PLAN.path}`
		);
		await expect(
			page.getByText(/Your unsaved version of inbox\/plan\.md was kept as/)
		).toBeVisible();
		const copies = api.callsTo('POST', '/v1/vault/files');
		expect(copies).toHaveLength(1);
		expect(new URLSearchParams(copies[0].search).get('path')).toMatch(
			/^inbox\/plan-conflict-\d{8}-\d{6}\.md$/
		);
		expect(sent, 'their version is not replaced').toHaveLength(1);
	});
});
