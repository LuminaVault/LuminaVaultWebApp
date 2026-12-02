/**
 * Markdown dropped on the Import page becomes a note, not an ingestion item.
 *
 * Hermes ingestion refuses `text/markdown` (the item ends `blocked_capability`),
 * so a `.md` sent down that path never reaches the vault. The page must write it
 * with `POST /v1/vault/files?note=true`, keeping the file's own name, and must
 * not open an ingestion batch for it.
 */

import { expect, gotoApp, test } from './fixtures/app';

test('a dropped markdown file is imported as a note with its own name', async ({ page, api }) => {
	await gotoApp(page, '/import');

	await page.locator('input[type="file"]').setInputFiles({
		name: 'The Lore.md',
		mimeType: 'text/markdown',
		buffer: Buffer.from('# The Lore\n\nSee [[Factions]].\n')
	});
	await expect(page.getByTestId('note-files')).toContainText('The Lore.md');

	await page.getByRole('button', { name: 'Capture 1 item' }).click();

	await expect(page.getByRole('heading', { name: 'Imported notes' })).toBeVisible();
	const uploads = api.callsTo('POST', '/v1/vault/files');
	expect(uploads).toHaveLength(1);
	const query = new URLSearchParams(uploads[0].search);
	// The file keeps its name, space included, and the space travels as %20:
	// the server reads a "+" in a query as a plus sign.
	expect(query.get('path')).toBe('inbox/The Lore.md');
	expect(uploads[0].search).toContain('path=inbox%2FThe%20Lore.md');
	expect(query.get('note')).toBe('true');
	expect(api.callsTo('POST', '/v1/ingestions'), 'markdown must not go to ingestion').toHaveLength(
		0
	);
});
