/**
 * Notion import (backlog E7.3), end to end against the mocked API.
 *
 * The contract is the "Wire contract" section of
 * `docs/superpowers/specs/2026-11-18-e7-notion-import.md`: one route, the ZIP
 * as the raw body, and the same report for the dry run and the import. The
 * card must show the dry run before anything is written, and must not send a
 * file the server would only refuse.
 */

import { expect, gotoApp, test } from './fixtures/app';
import { withStatus } from './fixtures/api-mock';

const ROUTE = '/v1/vault/import/notion';
const ZIP = {
	name: 'Export-1a2b.zip',
	mimeType: 'application/zip',
	buffer: Buffer.from('PK\u0003\u0004 not a real archive; the mock never opens it')
};

function report(dryRun: boolean) {
	return {
		dryRun,
		...(dryRun ? {} : { spaceId: '7b1f6c1e-0000-4000-8000-000000000001' }),
		spaceSlug: 'notion-archive',
		pages: 120,
		databases: 1,
		rows: 85,
		attachments: 40,
		written: dryRun ? 0 : 243,
		skipped: dryRun ? 0 : 2,
		failed: 0,
		links: {
			resolved: 410,
			external: 52,
			unresolved: 1,
			unresolvedList: [{ page: 'notion-archive/roadmap.md', target: 'Old page 1a2b.md' }]
		},
		columns: [
			{ database: 'Tasks', name: 'Status', type: 'select' },
			{ database: 'Tasks', name: 'Due', type: 'date' }
		],
		views: [
			{
				...(dryRun ? {} : { id: 'view-tasks-1' }),
				name: 'Tasks',
				folder: 'notion-archive/tasks'
			}
		],
		collisions: [{ from: 'Untitled 9f.md', to: 'notion-archive/untitled-2.md' }],
		files: [
			{
				entry: 'Roadmap 1a2b.md',
				savedPath: 'notion-archive/roadmap.md',
				kind: 'page',
				status: dryRun ? 'planned' : 'imported'
			},
			{ entry: 'Talk recording.mp4', kind: 'attachment', status: 'tooLarge' }
		],
		warnings: ['Tasks: column Due had date ranges; kept the start date']
	};
}

async function openCard(page: import('@playwright/test').Page) {
	await gotoApp(page, '/import');
	await page.getByRole('button', { name: /Moving from Notion/ }).click();
	await expect(page.getByRole('heading', { name: 'Import from Notion' })).toBeVisible();
}

test('a Notion export is checked first, then imported into the named Space', async ({
	page,
	api
}) => {
	api.override(`POST ${ROUTE}`, ({ url }: { url: URL }) =>
		report(url.searchParams.get('dryRun') === 'true')
	);
	await openCard(page);

	await expect(page.getByLabel('Space name')).toHaveValue('Notion');
	await expect(page.getByRole('button', { name: 'Check', exact: true })).toBeDisabled();
	await page.getByTestId('notion-zip-input').setInputFiles(ZIP);
	await page.getByLabel('Space name').fill('Notion & Archive');
	expect(api.callsTo('POST', ROUTE), 'nothing is sent before Check').toHaveLength(0);

	await page.getByRole('button', { name: 'Check', exact: true }).click();

	const shown = page.getByTestId('notion-report');
	await expect(shown.getByRole('heading', { name: /nothing has been written yet/ })).toBeVisible();
	await expect(page.getByTestId('notion-counts')).toHaveText(
		/120 pages · 1 database ·\s+85 rows · 40 attachments/
	);
	await expect(page.getByTestId('notion-links')).toHaveText(
		/410 resolved ·\s+52 external ·\s+1 unresolved/
	);
	await expect(page.getByTestId('notion-warnings')).toContainText('kept the start date');
	await expect(page.getByTestId('notion-columns')).toContainText('Status · select');
	await expect(page.getByTestId('notion-views')).toContainText('will be created');
	await expect(
		page.getByTestId('notion-views').getByRole('link'),
		'a view has no id, so no link, before it exists'
	).toHaveCount(0);
	await expect(page.getByTestId('notion-collisions')).toContainText('1 name clash');
	await expect(page.getByTestId('notion-left-out')).toContainText('1 file left out');

	// The unresolved list is there, but collapsed.
	const unresolved = page.getByTestId('notion-unresolved');
	await expect(unresolved.getByText('Old page 1a2b.md')).toBeHidden();
	await unresolved.locator('summary').click();
	await expect(unresolved.getByText('Old page 1a2b.md')).toBeVisible();

	const dryRuns = api.callsTo('POST', ROUTE);
	expect(dryRuns).toHaveLength(1);
	expect(dryRuns[0].search, 'the Space name is URL-encoded').toContain(
		'space=Notion%20%26%20Archive'
	);
	const dryQuery = new URLSearchParams(dryRuns[0].search);
	expect(dryQuery.get('space')).toBe('Notion & Archive');
	expect(dryQuery.get('dryRun')).toBe('true');
	expect(dryQuery.get('onConflict')).toBe('skip');
	expect(dryRuns[0].headers['content-type']).toBe('application/zip');

	await page.getByRole('button', { name: 'Import', exact: true }).click();

	await expect(shown.getByRole('heading', { name: 'Import finished' })).toBeVisible();
	await expect(page.getByTestId('notion-totals')).toHaveText(
		/243 written · 2 skipped ·\s+0 failed/
	);
	await expect(page.getByRole('link', { name: 'Open the Notion & Archive Space' })).toHaveAttribute(
		'href',
		'/vault?space=notion-archive'
	);
	await expect(
		page.getByTestId('notion-views').getByRole('link', { name: 'Tasks' })
	).toHaveAttribute('href', '/vault/table?view=view-tasks-1');

	const calls = api.callsTo('POST', ROUTE);
	expect(calls).toHaveLength(2);
	const query = new URLSearchParams(calls[1].search);
	expect(query.get('space')).toBe('Notion & Archive');
	expect(query.get('dryRun')).toBe('false');
	expect(query.get('onConflict')).toBe('skip');
	expect(calls[1].headers['content-type']).toBe('application/zip');
});

test('the server’s reason for refusing an export is shown as written', async ({ page, api }) => {
	api.override(
		`POST ${ROUTE}`,
		withStatus(400, {
			error: { message: 'The export has 6,204 notes; the limit is 5,000. Split it and retry.' }
		})
	);
	await openCard(page);
	await page.getByTestId('notion-zip-input').setInputFiles(ZIP);
	await page.getByRole('button', { name: 'Check', exact: true }).click();

	await expect(page.getByTestId('notion-import').getByRole('alert')).toHaveText(
		'The export has 6,204 notes; the limit is 5,000. Split it and retry.'
	);
	await expect(page.getByTestId('notion-report')).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Import', exact: true })).toHaveCount(0);
});

test('a file that is not a ZIP is refused without a request', async ({ page, api }) => {
	await openCard(page);
	await page.getByTestId('notion-zip-input').setInputFiles({
		name: 'Roadmap.md',
		mimeType: 'text/markdown',
		buffer: Buffer.from('# Roadmap\n')
	});

	await expect(page.getByTestId('notion-import').getByRole('alert')).toContainText(
		'Roadmap.md is not a .zip file'
	);
	await expect(page.getByRole('button', { name: 'Check', exact: true })).toBeDisabled();
	expect(api.callsTo('POST', ROUTE)).toHaveLength(0);
});
