/**
 * Backlog E8.4 part 2: the table view. A folder or tag scope runs
 * POST /v1/vault/query; a cell edit is one PATCH with If-Match of that row's
 * sha256 (a 412 reloads the row); the column menu sorts, groups and hides; a
 * view saves the query. With properties off the page says so and asks for
 * nothing else.
 */

import { withStatus } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';

const file = (name: string, properties: Record<string, unknown>, sha: string) => ({
	id: `file-${name}`,
	path: `projects/${name}.md`,
	contentType: 'text/markdown',
	sizeBytes: 80,
	sha256: sha.repeat(64),
	createdAt: '2026-11-01T10:00:00Z',
	properties
});
const PLAN = file('plan', { status: 'Doing', rating: 4 }, 'a');
const LAUNCH = file('launch', { status: 'Done', rating: 2 }, 'b');
const COLUMNS = [
	{ name: 'rating', type: 'number', options: [] },
	{ name: 'status', type: 'select', options: ['Doing', 'Done'] }
];
const TYPES = { types: COLUMNS };
const RESULT = {
	rows: [
		{ file: PLAN, properties: PLAN.properties },
		{ file: LAUNCH, properties: LAUNCH.properties }
	],
	columns: COLUMNS
};

test.describe('vault table', () => {
	test('off: says so and asks for nothing else', async ({ page, api }) => {
		await gotoApp(page, '/vault/table');
		await expect(page.getByText('Properties are off')).toBeVisible();
		expect(api.calls.some((c) => c.path === '/v1/vault/query')).toBe(false);
	});

	test.describe('on', () => {
		test.beforeEach(({ api }) => {
			api.override('GET /v1/vault/property-types', TYPES);
			api.override('GET /v1/vault/views', { views: [] });
			api.override('POST /v1/vault/query', RESULT);
		});

		const queries = (api: { calls: { method: string; path: string; body: unknown }[] }) =>
			api.calls.filter((c) => c.method === 'POST' && c.path === '/v1/vault/query');

		test('shows a folder and edits a cell with If-Match', async ({ page, api }) => {
			api.override('PATCH /v1/vault/properties', {
				...PLAN,
				sha256: 'c'.repeat(64),
				properties: { ...PLAN.properties, status: 'Done' }
			});
			await gotoApp(page, '/vault/table');
			await page.getByLabel('Folder').fill('projects');
			await page.getByRole('button', { name: 'Show', exact: true }).click();

			const table = page.getByTestId('property-table');
			await expect(table.getByRole('link', { name: 'plan' })).toBeVisible();
			await expect(table.getByRole('link', { name: 'launch' })).toBeVisible();
			expect(queries(api).at(-1)?.body).toEqual({ scope: { folder: 'projects' }, limit: 100 });
			await expect(page).toHaveURL(/\/vault\/table\?folder=projects$/);

			await table.getByRole('button', { name: 'Edit status of plan' }).click();
			await table.getByRole('combobox', { name: 'status of plan' }).selectOption('Done');
			await expect(table.getByRole('button', { name: 'Edit status of plan' })).toHaveText('Done');

			const patch = api.calls.find((c) => c.method === 'PATCH');
			expect(patch?.search).toBe('?path=projects%2Fplan.md');
			expect(patch?.body).toEqual({ set: { status: 'Done' } });
			expect(patch?.headers['if-match']).toBe(`"${PLAN.sha256}"`);
		});

		test('sorts, groups and hides from the column menu', async ({ page, api }) => {
			api.override('POST /v1/vault/query', {
				...RESULT,
				groups: [
					{ value: 'Doing', count: 1 },
					{ value: 'Done', count: 1 }
				]
			});
			await gotoApp(page, '/vault/table?tag=work');
			const table = page.getByTestId('property-table');
			await expect(table.getByRole('link', { name: 'plan' })).toBeVisible();
			expect(queries(api).at(-1)?.body).toEqual({ scope: { tag: 'work' }, limit: 100 });

			await table.getByRole('button', { name: 'rating column menu' }).click();
			await page.getByRole('menuitem', { name: 'Sort ascending' }).click();
			await expect
				.poll(() => queries(api).at(-1)?.body)
				.toMatchObject({ sort: [{ property: 'rating', dir: 'asc' }] });

			await table.getByRole('button', { name: 'status column menu' }).click();
			await page.getByRole('menuitem', { name: 'Group by this' }).click();
			await expect.poll(() => queries(api).at(-1)?.body).toMatchObject({ group: 'status' });
			await expect(table.getByTestId('group-header')).toHaveCount(2);

			await table.getByRole('button', { name: 'rating column menu' }).click();
			await page.getByRole('menuitem', { name: 'Hide' }).click();
			await expect(table.getByRole('button', { name: 'rating column menu' })).toHaveCount(0);
			await page.getByRole('button', { name: 'Show rating' }).click();
			await expect(table.getByRole('button', { name: 'rating column menu' })).toBeVisible();
		});

		test('saves the table as a view', async ({ page, api }) => {
			api.override('POST /v1/vault/views', {
				id: 'view-1',
				name: 'Projects',
				scope: { folder: 'projects' },
				columns: [],
				filter: [],
				sort: [],
				createdAt: '2026-11-18T10:00:00Z',
				updatedAt: '2026-11-18T10:00:00Z'
			});
			await gotoApp(page, '/vault/table?folder=projects');
			await expect(page.getByTestId('property-table')).toBeVisible();
			await page.getByLabel('View name').fill('Projects');
			await page.getByRole('button', { name: 'Save view' }).click();

			await expect(page.getByText('Saved “Projects”.')).toBeVisible();
			const nav = page.getByRole('navigation', { name: 'Saved views' });
			await expect(nav.getByRole('button', { name: 'Projects' })).toHaveAttribute(
				'aria-current',
				'page'
			);
			const post = api.calls.find((c) => c.method === 'POST' && c.path === '/v1/vault/views');
			expect(post?.body).toEqual({ name: 'Projects', scope: { folder: 'projects' }, columns: [] });
			await expect(page).toHaveURL(/\?view=view-1$/);
		});

		test('a row changed elsewhere is reported and reloaded', async ({ page, api }) => {
			api.override(
				'PATCH /v1/vault/properties',
				withStatus(412, { error: { message: 'precondition failed' } })
			);
			api.override('GET /v1/vault/files', {
				files: [{ ...PLAN, sha256: 'd'.repeat(64), properties: { status: 'Blocked', rating: 4 } }],
				limit: 50
			});
			await gotoApp(page, '/vault/table?folder=projects');
			const table = page.getByTestId('property-table');
			await table.getByRole('button', { name: 'Edit rating of plan' }).click();
			await table.getByRole('spinbutton', { name: 'rating of plan' }).fill('5');
			await table.getByRole('spinbutton', { name: 'rating of plan' }).press('Enter');

			await expect(page.getByRole('alert')).toContainText('changed somewhere else');
			await expect(table.getByRole('button', { name: 'Edit status of plan' })).toHaveText(
				'Blocked'
			);
			const reload = api.calls.find((c) => c.method === 'GET' && c.path === '/v1/vault/files');
			expect(reload?.search).toContain('q=projects%2Fplan.md');
		});
	});
});
