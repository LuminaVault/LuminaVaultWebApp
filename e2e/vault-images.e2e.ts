/**
 * Images in notes. Each check is that the picture was decoded
 * (`naturalWidth`), not that an `<img>` exists: a policy that blocks it, or a
 * path to nothing, leaves the element in place.
 */

import type { Locator, Page } from '@playwright/test';
import { withBytes, withStatus, withText } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';

const PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
	'base64'
);
const NOTE = {
	id: 'file-trip',
	path: 'travel/lisbon/trip.md',
	contentType: 'text/markdown',
	sizeBytes: 20,
	sha256: 'b'.repeat(64),
	createdAt: '2026-11-16T08:00:00Z'
};
const MAP = { ...NOTE, id: 'file-map', path: 'travel/files/old map.png', contentType: 'image/png' };
const TRAM = { ...NOTE, id: 'file-tram', path: 'inbox/tram.png', contentType: 'image/png' };
const MY_TRAM = { ...TRAM, id: 'file-my-tram', path: 'inbox/my-tram.png' };

const naturalWidth = (image: Locator) =>
	image.evaluate((node) => (node instanceof HTMLImageElement ? node.naturalWidth : -1));

async function openNote(page: Page, path = NOTE.path) {
	await gotoApp(page, '/vault');
	await page.getByRole('button', { name: path }).first().click();
}

test.describe('images in vault notes', () => {
	test.beforeEach(({ api }) => {
		api.override('GET /v1/vault/files', { files: [NOTE, MAP, MY_TRAM, TRAM], limit: 100 });
		api.override('GET /v1/vault/files/travel/files/old%20map.png', withBytes(PNG, 'image/png'));
		api.override(`GET /v1/vault/files/${TRAM.path}`, withBytes(PNG, 'image/png'));
	});

	test('shows an image by relative path and by Obsidian name', async ({ page, api }) => {
		api.override(
			`GET /v1/vault/files/${NOTE.path}`,
			withText('![Map](../files/old%20map.png)\n\n![[tram.png|40]]\n')
		);
		await openNote(page);

		await expect.poll(() => naturalWidth(page.getByRole('img', { name: 'Map' }))).toBe(1);
		const tram = page.getByRole('img', { name: 'tram.png' });
		await expect.poll(() => naturalWidth(tram)).toBe(1);
		await expect(tram).toHaveAttribute('width', '40');
		expect(api.callsTo('GET', `/v1/vault/files/${MY_TRAM.path}`)).toHaveLength(0);
	});

	test('finds an image at the root of the vault by name', async ({ page, api }) => {
		// As the server searches: part of the path, which has no leading slash.
		api.override('GET /v1/vault/files', ({ url }: { url: URL }) => ({
			files: [NOTE, { ...MAP, path: 'root.png' }].filter((file) =>
				file.path.includes(url.searchParams.get('q') ?? '')
			),
			limit: 100
		}));
		api.override(`GET /v1/vault/files/${NOTE.path}`, withText('![[root.png]]\n'));
		api.override('GET /v1/vault/files/root.png', withBytes(PNG, 'image/png'));
		await openNote(page);
		await expect.poll(() => naturalWidth(page.getByRole('img', { name: 'root.png' }))).toBe(1);
	});

	test('names an image that is not there', async ({ page, api }) => {
		api.override(`GET /v1/vault/files/${NOTE.path}`, withText('![Gone](gone.png)\n'));
		api.override('GET /v1/vault/files/travel/lisbon/gone.png', withStatus(404));
		api.override('GET /v1/vault/files/gone.png', withStatus(404));
		await openNote(page);
		await expect(page.getByRole('img', { name: 'Image not found: gone.png' })).toBeVisible();
	});

	test('loads images from other sites only when asked', async ({ page, api }) => {
		const fetched: string[] = [];
		await page.route('https://pictures.example/**', async (route) => {
			fetched.push(route.request().url());
			await route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
		});
		api.override(
			`GET /v1/vault/files/${NOTE.path}`,
			withText('![Sea](https://pictures.example/sea.png)\n\nThe end.\n')
		);
		await openNote(page);

		const sea = page.getByRole('img', { name: 'Sea' });
		await expect(sea).toBeVisible();
		await expect(page.getByTestId('remote-images')).toContainText('1 image from other sites');
		expect(fetched).toEqual([]);

		await page.getByRole('button', { name: 'Show images' }).click();
		await expect.poll(() => naturalWidth(sea)).toBe(1);

		await page.getByRole('button', { name: 'Hide images' }).click();
		await expect.poll(() => naturalWidth(sea)).toBe(0);

		// "Always show" is remembered for the next visit.
		await page.getByRole('button', { name: 'Always show' }).click();
		await expect.poll(() => naturalWidth(sea)).toBe(1);
		await openNote(page);
		await expect.poll(() => naturalWidth(page.getByRole('img', { name: 'Sea' }))).toBe(1);
	});

	test('asks again when the note gets an address that was not shown', async ({ page, api }) => {
		const fetched: string[] = [];
		await page.route('https://pictures.example/**', async (route) => {
			fetched.push(new URL(route.request().url()).pathname);
			await route.fulfill({ status: 200, contentType: 'image/png', body: PNG });
		});
		api.override(
			`GET /v1/vault/files/${NOTE.path}`,
			withText('![Sea](https://pictures.example/sea.png)')
		);
		api.override(`PUT /v1/vault/files/${NOTE.path}`, {
			path: NOTE.path,
			size: 30,
			contentType: 'text/markdown',
			sha256: 'c'.repeat(64)
		});
		await openNote(page);
		await page.getByRole('button', { name: 'Show images' }).click();
		await expect.poll(() => naturalWidth(page.getByRole('img', { name: 'Sea' }))).toBe(1);

		await page.getByRole('button', { name: `Edit ${NOTE.path}` }).click();
		await page.getByRole('textbox', { name: `Edit ${NOTE.path}` }).click();
		await page.keyboard.press('ControlOrMeta+End');
		await page.keyboard.type(' ![Sky](https://pictures.example/sky.png)');
		await page.getByRole('button', { name: 'Done' }).click();

		await expect(page.getByRole('img', { name: 'Sky' })).toBeVisible();
		await expect(page.getByTestId('remote-images')).toContainText('2 images from other sites');
		await expect(page.getByRole('button', { name: 'Show images' })).toBeVisible();
		expect(fetched).not.toContain('/sky.png');
	});

	test('opens an image file from the list', async ({ page, api }) => {
		await openNote(page, TRAM.path);
		await expect.poll(() => naturalWidth(page.getByRole('img', { name: 'tram.png' }))).toBe(1);
		expect(api.callsTo('GET', `/v1/vault/files/${TRAM.path}`)).toHaveLength(1);
	});
});
