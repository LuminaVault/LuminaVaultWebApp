/**
 * A link to a note opens it however old it is. The page lists the newest 100
 * files; citations, backlinks and table rows can name any of them.
 */

import type { Page } from '@playwright/test';
import { withStatus, withText } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';

function file(n: number, path = `notes/${String(n).padStart(3, '0')}.md`) {
	return {
		id: `file-${n}`,
		path,
		contentType: 'text/markdown',
		sizeBytes: 64,
		createdAt: '2026-12-23T12:45:03Z'
	};
}
const CURSOR = '2026-12-23T12:45:03Z';
const NEWEST = Array.from({ length: 100 }, (_, i) => file(i));
const OLDEST = file(149);
const TEXT = Array.from({ length: 60 }, (_, i) => `Line ${i + 1} of the oldest note`).join('\n');
const noLinks = { incoming: [], outgoing: [] };

/** The server's listing: the newest 100, or what matches `q`. */
function listing(extra: ReturnType<typeof file>[], inSpace: ReturnType<typeof file>[] = []) {
	return ({ url }: { url: URL }) => {
		const q = url.searchParams.get('q');
		const space = url.searchParams.has('space');
		if (q === null) {
			return space
				? { files: inSpace, limit: 100 }
				: { files: NEWEST, limit: 100, nextBefore: CURSOR };
		}
		const all = space ? inSpace : [...NEWEST, ...extra];
		return {
			files: all.filter((f) => f.path.normalize('NFC').includes(q.normalize('NFC'))),
			limit: 100
		};
	};
}

const openPath = (page: Page) => page.locator('p.truncate.font-medium');

test.describe('opening a note from a link', () => {
	test.beforeEach(({ api }) => {
		api.override('GET /v1/vault/files', listing([OLDEST]));
		api.override('GET /v1/vault/files/notes/149.md', withText(TEXT));
		api.override('GET /v1/vault/links/file-149', {
			vaultFileID: 'file-149',
			path: OLDEST.path,
			...noLinks
		});
	});

	test('a citation to a note outside the newest 100 opens at its line', async ({ page }) => {
		await gotoApp(page, '/vault?path=notes%2F149.md&line=58');

		await expect(openPath(page)).toHaveText('notes/149.md');
		await expect(page.getByText('Cited at line 58')).toBeVisible();
		await expect(page.locator('#vault-line-58')).toBeInViewport();
	});

	test('it stays open when the list refreshes itself', async ({ page, api }) => {
		await page.clock.install();
		await gotoApp(page, '/vault?path=notes%2F149.md');
		await expect(openPath(page)).toHaveText('notes/149.md');

		const lists = () =>
			api.calls.filter((c) => c.path === '/v1/vault/files' && !c.search.includes('q=')).length;
		const before = lists();
		await page.clock.runFor(120_000);
		await expect.poll(lists).toBeGreaterThan(before);
		await expect(openPath(page)).toHaveText('notes/149.md');
	});

	test('a backlink opens it too', async ({ page, api }) => {
		api.override('GET /v1/vault/links/file-0', {
			vaultFileID: 'file-0',
			path: NEWEST[0].path,
			incoming: [
				{
					sourcePath: OLDEST.path,
					rawTarget: '000',
					targetSlug: '000',
					sourceLine: 3,
					resolutionState: 'resolved'
				}
			],
			outgoing: []
		});
		await gotoApp(page, '/vault');
		await page.getByRole('button', { name: 'notes/000.md' }).click();
		await page.getByTestId('note-links').getByRole('button', { name: OLDEST.path }).click();

		await expect(openPath(page)).toHaveText('notes/149.md');
	});

	test('an accented name opens whichever way the accent is written', async ({ page, api }) => {
		const cafe = file(150, 'notes/café.md'.normalize('NFC'));
		api.override('GET /v1/vault/files', listing([cafe]));
		api.override('GET /v1/vault/links/file-150', {
			vaultFileID: 'file-150',
			path: cafe.path,
			...noLinks
		});
		await gotoApp(page, `/vault?path=${encodeURIComponent('notes/café.md'.normalize('NFD'))}`);

		await expect(openPath(page)).toHaveText(cafe.path);
	});

	test('a note in another Space opens, and the page says the filter is gone', async ({
		page,
		api
	}) => {
		api.override('GET /v1/vault/files', listing([OLDEST], [file(7)]));
		await gotoApp(page, '/vault?space=work-notes&path=notes%2F149.md&line=58');

		await expect(openPath(page)).toHaveText('notes/149.md');
		await expect(
			page.getByText('That note is outside the Space, so all notes are shown.')
		).toBeVisible();
		await expect(page).toHaveURL(/\/vault$/);
		await expect(page.getByText('100+ files')).toBeVisible();
		await expect(page.locator('#vault-line-58')).toBeInViewport();
	});

	test('an old note in the same Space keeps the filter', async ({ page, api }) => {
		api.override('GET /v1/vault/files', ({ url }) =>
			url.searchParams.has('q')
				? { files: url.searchParams.get('space') === 'work-notes' ? [OLDEST] : [], limit: 100 }
				: { files: [file(7)], limit: 100 }
		);
		await gotoApp(page, '/vault?space=work-notes&path=notes%2F149.md');

		await expect(openPath(page)).toHaveText('notes/149.md');
		await expect(page).toHaveURL(/space=work-notes/);
	});

	test('a link to a deleted note says it is gone, with no note open', async ({ page }) => {
		await gotoApp(page, '/vault?path=notes%2Fgone.md');

		await expect(page.getByRole('alert')).toHaveText(
			'No vault file at “notes/gone.md”. It may have been moved or deleted.'
		);
		await page.getByRole('button', { name: 'notes/001.md' }).click();
		await expect(page.getByRole('alert')).toHaveCount(0);
	});

	test('a failed lookup is not reported as a deleted note', async ({ page, api }) => {
		api.override('GET /v1/vault/files', ({ url }) =>
			url.searchParams.has('q')
				? withStatus(503)
				: { files: NEWEST, limit: 100, nextBefore: CURSOR }
		);
		await gotoApp(page, '/vault?path=notes%2F149.md');

		await expect(page.getByRole('alert')).toBeVisible();
		await expect(page.getByRole('alert')).not.toContainText('moved or deleted');
	});
});
