/**
 * Obsidian vault import, end to end against the mocked API.
 *
 * The fixture vault (`fixtures/obsidian-vault/Second Brain`) has two top-level
 * folders, a root note, Obsidian's own `.obsidian/` folder, an attachment and
 * two notes whose names become the same file. The review must say all of that
 * before anything is sent, and the run must send one request per Space with
 * paths relative to it.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, gotoApp, test } from './fixtures/app';
import { TEAM_VAULT_ID, teamVault, USER_ID, vaults } from './fixtures/payloads';

const VAULT = path.join(
	path.dirname(fileURLToPath(import.meta.url)),
	'fixtures/obsidian-vault/Second Brain'
);

type BulkBody = { space: string; onConflict: string; files: { path: string; content: string }[] };

test('a vault is reviewed, then imported one Space per top-level folder', async ({ page, api }) => {
	await gotoApp(page, '/import');
	await page.getByRole('link', { name: /Moving from Obsidian/ }).click();
	await expect(page.getByRole('heading', { name: 'Import an Obsidian vault' })).toBeVisible();

	await page.getByTestId('vault-folder-input').setInputFiles(VAULT);

	await expect(page.getByRole('heading', { name: 'Review “Second Brain”' })).toBeVisible();
	await expect(page.getByText('4 notes in 3 Spaces')).toBeVisible();
	await expect(page.getByRole('checkbox', { name: 'Import Journal' })).toBeChecked();
	await expect(page.getByRole('checkbox', { name: 'Import Second Brain' })).toBeChecked();
	await expect(page.getByText('1 name clash')).toBeVisible();
	await expect(page.getByTestId('skipped-files')).toContainText('1 file left out');
	expect(
		api.callsTo('POST', '/v1/import/vault-bulk'),
		'nothing is sent before confirming'
	).toHaveLength(0);

	await page.getByRole('button', { name: 'Import 4 notes and 1 image' }).click();

	await expect(page.getByRole('heading', { name: 'Import finished' })).toBeVisible();
	await expect(page.getByTestId('import-totals')).toContainText(/Imported\s*4/);
	const bodies = api
		.callsTo('POST', '/v1/import/vault-bulk')
		.map((c) => c.body as unknown as BulkBody);
	expect(bodies.map((b) => [b.space, b.onConflict, b.files.map((f) => f.path)])).toEqual([
		['Journal', 'skip', ['2026-11-16.md']],
		['Lore', 'skip', ['People/Ada.md', 'The Last Light!.md']],
		['Second Brain', 'skip', ['Welcome.md']]
	]);
	expect(bodies[1].files[1].content).toContain('slugifies the same');
	await expect(page.getByRole('link', { name: 'Lore' })).toHaveAttribute('href', /\/spaces\//);

	// The image: `Attachments` has no notes, so it goes to the vault's own Space.
	const [image, ...rest] = api.callsTo('POST', '/v1/vault/files');
	expect(rest).toHaveLength(0);
	expect(new URLSearchParams(image.search).get('path')).toBe('inbox/map.png');
	expect(new URLSearchParams(image.search).get('space_id')).toBeTruthy();
	expect(image.headers['content-type']).toBe('image/png');
	expect(image.headers['if-none-match']).toBe('*');
	await expect(page.getByTestId('image-totals')).toHaveText('1 image added');
});

test('unticked Spaces stay out, and notes kept by the server are listed', async ({ page, api }) => {
	api.override('POST /v1/import/vault-bulk', ({ body }: { body: Record<string, unknown> }) => {
		const files = (body.files as { path: string }[]).map((file) => ({
			path: file.path,
			savedPath: `lore/${file.path.toLowerCase()}`,
			status: file.path === 'People/Ada.md' ? 'exists' : 'updated'
		}));
		return {
			spaceID: '00000000-0000-4000-8000-000000000001',
			spaceSlug: 'lore',
			imported: 1,
			skipped: 1,
			failed: 0,
			files
		};
	});
	await gotoApp(page, '/import/vault');
	await page.getByTestId('vault-folder-input').setInputFiles(VAULT);

	await page.getByRole('checkbox', { name: 'Import Journal' }).uncheck();
	await page.getByRole('checkbox', { name: 'Import Second Brain' }).uncheck();
	await page.getByLabel(/Replace it with the vault's version/).check();
	await page.getByRole('button', { name: 'Import 2 notes', exact: true }).click();

	await expect(page.getByRole('heading', { name: 'Import finished' })).toBeVisible();
	const bodies = api
		.callsTo('POST', '/v1/import/vault-bulk')
		.map((c) => c.body as unknown as BulkBody);
	expect(bodies.map((b) => [b.space, b.onConflict])).toEqual([['Lore', 'overwrite']]);
	await expect(page.getByText('1 note to check')).toBeVisible();
	await expect(page.getByText('Lore/People/Ada.md', { exact: true })).toBeVisible();
	await expect(
		page.getByText(/Kept your note \(lore\/people\/ada\.md was left as it is\)/)
	).toBeVisible();
});

test('an image that is already there is not sent again', async ({ page, api }) => {
	api.override('GET /v1/vault/files', {
		files: [{ path: 'second-brain/map.png', contentType: 'image/png', size: 3 }],
		limit: 200
	});
	await gotoApp(page, '/import/vault');
	await page.getByTestId('vault-folder-input').setInputFiles(VAULT);
	await page.getByRole('button', { name: 'Import 4 notes and 1 image' }).click();

	await expect(page.getByTestId('image-totals')).toHaveText('0 images added · 1 already there');
	expect(api.callsTo('POST', '/v1/vault/files')).toHaveLength(0);
});

test('a team vault sends the user to their personal vault first', async ({ page, api }) => {
	api.override('GET /v1/vaults', [...vaults, teamVault]);
	// A new tab with the team vault chosen earlier: the page has to find out by
	// itself which kind of vault that is.
	await page.addInitScript(([key, id]) => localStorage.setItem(key, id), [
		`lv_active_vault_${USER_ID}`,
		TEAM_VAULT_ID
	] as const);
	await gotoApp(page, '/import/vault');
	await expect(page.getByTestId('team-vault-notice')).toContainText('Acme');
	await expect(page.getByTestId('vault-folder-input')).toHaveCount(0);

	await page.getByRole('button', { name: 'Switch to my personal vault' }).click();
	await expect(page.getByTestId('vault-folder-input')).toBeAttached();
});
