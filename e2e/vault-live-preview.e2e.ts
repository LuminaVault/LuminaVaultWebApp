/**
 * Backlog E5.2: live preview in the note editor. Markdown syntax is hidden on
 * the lines the cursor is not on and comes back on the line it is on; what is
 * saved is the text as typed.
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

const TEXT =
	'# Plan\n\nSee [the docs](https://example.com) and **this**, or [[Other note]].\n\nlast';

test.describe('vault note editor live preview', () => {
	test('hides syntax off the cursor line, shows it on it, and saves the text as typed', async ({
		page,
		api
	}) => {
		api.override('GET /v1/vault/files', { files: [PLAN], limit: 100 });
		api.override(`GET /v1/vault/files/${PLAN.path}`, withText(TEXT));
		// Every script the page fetches, and whether it is the live-preview code.
		const scripts: { url: string; preview: Promise<boolean> }[] = [];
		page.on('response', (response) => {
			if (!new URL(response.url()).pathname.endsWith('.js')) return;
			scripts.push({
				url: response.url(),
				preview: response.text().then(
					(body) => body.includes('cm-lp-heading'),
					() => false
				)
			});
		});
		await gotoApp(page, '/vault');
		await page.getByText(PLAN.path).first().click();
		const edit = page.getByRole('button', { name: `Edit ${PLAN.path}` });
		await expect(edit).toBeVisible();
		await page.waitForLoadState('networkidle');
		const beforeEdit = scripts.length;
		await edit.click();

		const editor = page.getByRole('textbox', { name: `Edit ${PLAN.path}` });
		await editor.click();
		await page.keyboard.press('ControlOrMeta+End');

		const lines = editor.locator('.cm-line');
		await expect(lines.nth(0)).toHaveText('Plan');

		// Lazy: the decorations arrive as a chunk of their own, and only now.
		const isPreview = await Promise.all(scripts.map((script) => script.preview));
		expect(isPreview.slice(0, beforeEdit), 'not fetched before Edit').not.toContain(true);
		expect(isPreview.slice(beforeEdit), 'fetched when the editor opens').toContain(true);
		await expect(lines.nth(0)).toHaveClass(/cm-lp-h1/);
		await expect(lines.nth(2)).toHaveText('See the docs and this, or [[Other note]].');

		// The heading is larger than body text.
		const sizes = await lines.evaluateAll((els) =>
			els.map((el) => parseFloat(getComputedStyle(el).fontSize))
		);
		expect(sizes[0]).toBeGreaterThan(sizes[2]);

		// Moving onto a line brings its syntax back.
		await page.keyboard.press('ControlOrMeta+Home');
		await expect(lines.nth(0)).toHaveText('# Plan');
		await page.keyboard.press('ArrowDown');
		await page.keyboard.press('ArrowDown');
		await expect(lines.nth(0)).toHaveText('Plan');
		await expect(lines.nth(2)).toHaveText(
			'See [the docs](https://example.com) and **this**, or [[Other note]].'
		);

		const saved = page.waitForRequest(
			(request) =>
				request.method() === 'PUT' &&
				new URL(request.url()).pathname === `/v1/vault/files/${PLAN.path}`
		);
		await page.keyboard.press('ControlOrMeta+End');
		await page.keyboard.type(' line');
		await page.keyboard.press('ControlOrMeta+s');
		expect((await saved).postData()).toBe(`${TEXT} line`);
		await expect(page.getByTestId('editor-status')).toHaveText('Saved');
	});
});
