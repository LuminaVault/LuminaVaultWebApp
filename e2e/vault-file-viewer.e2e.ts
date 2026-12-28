/**
 * Files in the vault that are not text. The recording has to load (`duration`),
 * and the page must report nothing blocked: an element is there even when the
 * site's own policy refuses its contents.
 */

import type { Page } from '@playwright/test';
import { withBytes, withStatus, withText } from './fixtures/api-mock';
import { expect, gotoApp, test } from './fixtures/app';

const FILE = { sizeBytes: 20, sha256: 'b'.repeat(64), createdAt: '2026-12-28T15:58:00Z' };
const PDF = { ...FILE, id: 'pdf', path: 'inbox/report.pdf', contentType: 'application/pdf' };
const WAV = { ...FILE, id: 'wav', path: 'inbox/memo.wav', contentType: 'audio/wav' };
const MP4 = { ...FILE, id: 'mp4', path: 'inbox/clip.mp4', contentType: 'video/mp4' };
const NOTE = { ...FILE, id: 'note', path: 'inbox/list.md', contentType: 'text/markdown' };

const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n');

/** One second of silence. */
function silence(): Buffer {
	const rate = 8000;
	const header = Buffer.alloc(44);
	header.write('RIFF', 0);
	header.writeUInt32LE(36 + rate, 4);
	header.write('WAVEfmt ', 8);
	header.writeUInt32LE(16, 16);
	header.writeUInt16LE(1, 20);
	header.writeUInt16LE(1, 22);
	header.writeUInt32LE(rate, 24);
	header.writeUInt32LE(rate, 28);
	header.writeUInt16LE(1, 32);
	header.writeUInt16LE(8, 34);
	header.write('data', 36);
	header.writeUInt32LE(rate, 40);
	return Buffer.concat([header, Buffer.alloc(rate, 128)]);
}

/** Collects what the page's policy blocks, and says whether it can show PDFs. */
async function prepare(page: Page, showsPDFs: boolean) {
	await page.addInitScript((shows) => {
		Object.defineProperty(navigator, 'pdfViewerEnabled', { get: () => shows });
		document.addEventListener('securitypolicyviolation', (event) => {
			document.documentElement.dataset.blocked = event.effectiveDirective;
		});
	}, showsPDFs);
}

const nothingBlocked = (page: Page) =>
	expect(page.locator('html')).not.toHaveAttribute('data-blocked');

async function open(page: Page, path: string) {
	await gotoApp(page, '/vault');
	await page.getByRole('button', { name: path }).first().click();
}

test.describe('files that are not text', () => {
	test.beforeEach(({ api }) => {
		api.override('GET /v1/vault/files', { files: [PDF, WAV, MP4, NOTE], limit: 100 });
		api.override(`GET /v1/vault/files/${PDF.path}`, withBytes(PDF_BYTES, 'application/pdf'));
		api.override(`GET /v1/vault/files/${WAV.path}`, withBytes(silence(), 'audio/wav'));
		api.override(`GET /v1/vault/files/${MP4.path}`, withBytes(Buffer.from('mp4'), 'video/mp4'));
	});

	test('a PDF opens in the page', async ({ page }) => {
		await prepare(page, true);
		await open(page, PDF.path);
		await expect(page.getByTitle('report.pdf')).toHaveAttribute('src', /^blob:/);
		await expect(page.getByText('%PDF-1.4')).toHaveCount(0);
		await nothingBlocked(page);
	});

	test('a browser that cannot show PDFs offers the download', async ({ page }) => {
		await prepare(page, false);
		await open(page, PDF.path);
		await expect(page.getByText('This browser cannot show PDFs.')).toBeVisible();
		await expect(page.getByTitle('report.pdf')).toHaveCount(0);

		const download = page.waitForEvent('download');
		await page.getByRole('button', { name: 'Download report.pdf' }).click();
		expect((await download).suggestedFilename()).toBe('report.pdf');
	});

	test('a recording can be played', async ({ page }) => {
		await prepare(page, true);
		await open(page, WAV.path);
		const player = page.getByLabel('memo.wav', { exact: true });
		await expect
			.poll(() => player.evaluate((node) => (node instanceof HTMLMediaElement ? node.duration : 0)))
			.toBe(1);
		await nothingBlocked(page);
	});

	test('a video is not loaded until it is downloaded', async ({ page, api }) => {
		await open(page, MP4.path);
		const button = page.getByRole('button', { name: 'Download clip.mp4' });
		await expect(button).toBeVisible();
		expect(api.callsTo('GET', `/v1/vault/files/${MP4.path}`)).toHaveLength(0);

		const download = page.waitForEvent('download');
		await button.click();
		expect((await download).suggestedFilename()).toBe('clip.mp4');
	});

	test('a file that does not load says so', async ({ page, api }) => {
		api.override(`GET /v1/vault/files/${WAV.path}`, withStatus(404));
		await open(page, WAV.path);
		await expect(page.getByRole('alert')).toBeVisible();
	});

	test('to-do items in a note show their boxes', async ({ page, api }) => {
		api.override(`GET /v1/vault/files/${NOTE.path}`, withText('- [ ] Bread\n- [x] Milk\n'));
		await open(page, NOTE.path);
		await expect(page.getByRole('checkbox', { name: 'To do' })).not.toBeChecked();
		await expect(page.getByRole('checkbox', { name: 'Done' })).toBeChecked();
	});
});
