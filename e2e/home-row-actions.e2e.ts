/**
 * Acting on what you saved, from the screen you saved it on.
 *
 * Home listed your captures and then offered nothing to do with them — the
 * server has had `DELETE /v1/vault/files/**` and `POST /v1/vault/files/move`
 * the whole time and the web app simply never called either.
 *
 * The claim worth defending in a browser is the undo window. Delete is not
 * reversible on the server: the same request drops the memories derived from
 * the file. So the row must leave the screen before the request is sent, and
 * an Undo inside the window must mean no request was ever made — asserting
 * that on the recorded calls is the only way to tell the difference between a
 * real window and a row that was deleted and put back by a refresh.
 */

import { withStatus } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';

const ROW = /migration/;

test.describe('recent saves row actions', () => {
	test('deleting takes the row off screen before it asks the server', async ({ page, api }) => {
		await gotoApp(page, '/home');
		await expect(page.getByRole('link', { name: ROW })).toBeVisible();

		await page
			.getByRole('button', { name: /^Delete / })
			.first()
			.click();

		await expect(page.getByRole('link', { name: ROW })).toBeHidden();
		expect(
			api.calls.some((call) => call.method === 'DELETE'),
			'the window has not closed yet, so nothing should have been sent'
		).toBe(false);
	});

	test('undo inside the window keeps the row and never calls the server', async ({ page, api }) => {
		await gotoApp(page, '/home');

		await page
			.getByRole('button', { name: /^Delete / })
			.first()
			.click();
		await page.getByRole('button', { name: 'Undo' }).click();

		await expect(page.getByRole('link', { name: ROW })).toBeVisible();
		expect(api.calls.some((call) => call.method === 'DELETE')).toBe(false);
	});

	test('the delete lands once the window closes', async ({ page, api }) => {
		await gotoApp(page, '/home');

		await page
			.getByRole('button', { name: /^Delete / })
			.first()
			.click();

		await expect
			.poll(
				() =>
					api.calls.some(
						(call) => call.method === 'DELETE' && call.path.startsWith('/v1/vault/files/')
					),
				{ timeout: 15_000 }
			)
			.toBe(true);
	});

	test('renaming moves the file rather than writing a second one', async ({ page, api }) => {
		await gotoApp(page, '/home');

		await page
			.getByRole('button', { name: /^Rename / })
			.first()
			.click();
		await page.getByRole('textbox', { name: 'New filename' }).fill('renamed.md');
		await page.getByRole('button', { name: 'Rename', exact: true }).click();

		await expect
			.poll(() =>
				api.calls.some((call) => call.method === 'POST' && call.path === '/v1/vault/files/move')
			)
			.toBe(true);

		// A rename that uploaded instead would leave the original behind.
		expect(
			api.calls.some((call) => call.method === 'POST' && call.path === '/v1/vault/files'),
			'rename must not go through the upload path'
		).toBe(false);
		await expect(page.getByRole('link', { name: /renamed/ })).toBeVisible();
	});

	test('a name the server would refuse is made legal, and keeps its extension', async ({
		page,
		api
	}) => {
		await gotoApp(page, '/home');

		await page
			.getByRole('button', { name: /^Rename / })
			.first()
			.click();
		const field = page.getByRole('textbox', { name: 'New filename' });
		const original = await field.inputValue();
		const ext = original.slice(original.lastIndexOf('.'));
		await field.fill('Plan (v2)');
		await page.getByRole('button', { name: 'Rename', exact: true }).click();

		await expect.poll(() => api.callsTo('POST', '/v1/vault/files/move').length).toBe(1);
		const { newPath } = api.callsTo('POST', '/v1/vault/files/move')[0].body as { newPath: string };
		expect(newPath.slice(newPath.lastIndexOf('/') + 1)).toBe(`Plan v2${ext}`);
	});

	test('a rename the server refuses says why in the dialog, which stays open', async ({
		page,
		api
	}) => {
		api.override(
			'POST /v1/vault/files/move',
			withStatus(409, { error: { message: 'destination path already exists' } })
		);
		await gotoApp(page, '/home');

		await page
			.getByRole('button', { name: /^Rename / })
			.first()
			.click();
		await page.getByRole('textbox', { name: 'New filename' }).fill('taken');
		await page.getByRole('button', { name: 'Rename', exact: true }).click();

		const dialog = page.getByRole('dialog');
		await expect(dialog.getByRole('alert')).toContainText('destination path already exists');
		await expect(page.getByRole('textbox', { name: 'New filename' })).toBeVisible();
	});
});
