/** Adding images in the note editor: paste, drop and the file picker. */

import type { Page } from '@playwright/test';
import { withBytes, withStatus, withText, type ApiMock } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';

const PNG_BASE64 =
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const PNG = Buffer.from(PNG_BASE64, 'base64');
const NOTE = {
	id: 'file-plan',
	path: 'work/plan.md',
	spaceId: 'space-work',
	contentType: 'text/markdown',
	sizeBytes: 20,
	sha256: 'b'.repeat(64),
	createdAt: '2026-11-16T08:00:00Z'
};
const STORED = 'work/image-20261222-120000-abc123.png';
const SAVED = { path: NOTE.path, size: 30, contentType: 'text/markdown', sha256: 'c'.repeat(64) };

async function openEditor(page: Page) {
	await gotoApp(page, '/vault');
	await page.getByRole('button', { name: NOTE.path }).first().click();
	await page.getByRole('button', { name: `Edit ${NOTE.path}` }).click();
	const editor = page.getByRole('textbox', { name: `Edit ${NOTE.path}` });
	await editor.click();
	await page.keyboard.press('ControlOrMeta+End');
	return editor;
}

/** Sends a paste or drop carrying a PNG, and text if given, to the editor. */
async function give(page: Page, type: 'paste' | 'drop', text = '', html = '') {
	await page.getByRole('textbox', { name: `Edit ${NOTE.path}` }).evaluate(
		(node, { event, base64, plain, rich }) => {
			const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
			const data = new DataTransfer();
			data.items.add(new File([bytes], 'image.png', { type: 'image/png' }));
			if (plain) data.setData('text/plain', plain);
			if (rich) data.setData('text/html', rich);
			const at = node.getBoundingClientRect();
			const init = { bubbles: true, cancelable: true };
			node.dispatchEvent(
				event === 'paste'
					? new ClipboardEvent('paste', { ...init, clipboardData: data })
					: new DragEvent('drop', {
							...init,
							dataTransfer: data,
							clientX: at.left + 5,
							clientY: at.top + 5
						})
			);
		},
		{ event: type, base64: PNG_BASE64, plain: text, rich: html }
	);
}

const uploads = (api: ApiMock) => api.callsTo('POST', '/v1/vault/files');

test.describe('adding images to a note', () => {
	test.beforeEach(({ api }) => {
		api.override('GET /v1/vault/files', { files: [NOTE], limit: 100 });
		api.override(`GET /v1/vault/files/${NOTE.path}`, withText('Plan'));
		api.override(`PUT /v1/vault/files/${NOTE.path}`, SAVED);
		api.override('POST /v1/vault/files', { ...SAVED, path: STORED, contentType: 'image/png' });
		api.override(`GET /v1/vault/files/${STORED}`, withBytes(PNG, 'image/png'));
	});

	test('a pasted image is stored beside the note, linked, and shown', async ({ page, api }) => {
		const editor = await openEditor(page);
		await give(page, 'paste');
		await expect(editor).toContainText(`Plan![[${STORED}]]`);

		expect(uploads(api)).toHaveLength(1);
		const query = new URLSearchParams(uploads(api)[0].search);
		expect(query.get('path')).toMatch(/^inbox\/image-\d{8}-\d{6}-[0-9a-f]{6}\.png$/);
		expect(query.get('space_id')).toBe('space-work');

		await page.getByRole('button', { name: 'Done' }).click();
		const image = page.getByRole('img', { name: STORED.split('/')[1] });
		await expect
			.poll(() => image.evaluate((node) => (node as HTMLImageElement).naturalWidth))
			.toBe(1);
	});

	test('dropped and picked images are added too', async ({ page, api }) => {
		const editor = await openEditor(page);
		await give(page, 'drop');
		await expect(editor).toContainText(`![[${STORED}]]`);
		await page
			.getByLabel('Images to add')
			.setInputFiles({ name: 'b.png', mimeType: 'image/png', buffer: PNG });
		await expect.poll(() => uploads(api).length).toBe(2);
		await expect
			.poll(async () => ((await editor.textContent()) ?? '').split(`![[${STORED}]]`).length - 1)
			.toBe(2);
	});

	test('text that comes with a picture of itself is pasted as text', async ({ page, api }) => {
		const editor = await openEditor(page);
		await give(page, 'paste', ' A1 B1', '<table><tr><td>A1</td><td>B1</td></tr></table>');
		await expect(editor).toContainText('Plan A1 B1');
		expect(uploads(api)).toHaveLength(0);
	});

	test('an image file copied with its name is added, not its name', async ({ page, api }) => {
		const editor = await openEditor(page);
		await give(page, 'paste', 'photo.png');
		await expect(editor).toHaveText(`Plan![[${STORED}]]`);
		expect(uploads(api)).toHaveLength(1);
	});

	test('pictures and words stay in the order they were added', async ({ page, api }) => {
		const editor = await openEditor(page);
		await give(page, 'paste');
		await expect(editor).toHaveText(`Plan![[${STORED}]]`);
		api.override('POST /v1/vault/files', { ...SAVED, path: 'work/second.png' });
		await give(page, 'paste');
		await expect(editor).toHaveText(`Plan![[${STORED}]]![[work/second.png]]`);
		await page.keyboard.type(' end');
		await expect(editor).toHaveText(`Plan![[${STORED}]]![[work/second.png]] end`);
	});

	test('selected text survives a paste that fails', async ({ page, api }) => {
		api.override('POST /v1/vault/files', withStatus(413, { error: { message: 'too large' } }));
		const editor = await openEditor(page);
		await page.keyboard.press('ControlOrMeta+A');
		await give(page, 'paste');
		await expect(page.getByText(/Could not add image\.png/)).toBeVisible();
		await expect(editor).toHaveText('Plan');
	});

	test('the image keeps its place when everything around it is replaced', async ({ page }) => {
		let answer = () => {};
		const held = new Promise<void>((resolve) => {
			answer = resolve;
		});
		await page.route('**/v1/vault/files?*', async (route) => {
			if (route.request().method() === 'POST') await held;
			await route.fallback();
		});
		const editor = await openEditor(page);
		await give(page, 'paste');
		await expect(page.getByText('Adding image…').first()).toBeVisible();
		await expect(page.getByRole('button', { name: 'Adding image…' })).toBeDisabled();
		await page.keyboard.press('ControlOrMeta+A');
		await page.keyboard.type('New');
		answer();
		await expect(editor).toHaveText(`New![[${STORED}]]`);
	});

	test('a refused image says so and leaves the note as it was', async ({ page, api }) => {
		api.override('POST /v1/vault/files', withStatus(413, { error: { message: 'too large' } }));
		const editor = await openEditor(page);
		await give(page, 'paste');
		await expect(page.getByText(/Could not add image\.png/)).toBeVisible();
		await expect(editor).toHaveText('Plan');
		await expect(page.getByRole('button', { name: 'Done' })).toBeEnabled();
	});
});
