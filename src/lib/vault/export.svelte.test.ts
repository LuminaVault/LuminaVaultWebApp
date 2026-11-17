/**
 * Vault export. The endpoint streams a ZIP, so this is the one call in the
 * app that is not JSON — the interesting parts are the filename (a user ends
 * up with several of these in a Downloads folder) and the object-URL
 * lifecycle (a leaked blob URL pins the whole archive in memory).
 *
 * This module has no Svelte component in it. It carries the `.svelte.test.ts`
 * suffix anyway because that is this project's selector (see
 * `vite.config.ts`'s `client` test project) for "run this against a real
 * browser DOM" — `document`, `URL.createObjectURL` and anchor clicks behave
 * differently under real Chromium than under a DOM approximation, and the
 * download flow below is exactly the kind of code where that difference
 * matters.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadVaultExport, vaultExportFilename } from './export';

describe('vaultExportFilename', () => {
	it('is dated so repeated exports do not collide', () => {
		expect(vaultExportFilename(new Date('2026-09-11T14:30:00Z'))).toBe(
			'luminavault-export-2026-09-11.zip'
		);
	});

	it('zero-pads month and day', () => {
		expect(vaultExportFilename(new Date('2026-01-05T00:00:00Z'))).toBe(
			'luminavault-export-2026-01-05.zip'
		);
	});
});

describe('downloadVaultExport', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('requests the export endpoint, triggers a real click, and revokes the object URL', async () => {
		const blob = new Blob(['PK'], { type: 'application/zip' });
		const api = { requestBlob: vi.fn().mockResolvedValue(blob) };

		// Spy on the real `URL` statics rather than replacing the global — a
		// stubbed-out `URL` object can pass a test by construction instead of by
		// verifying what the code under test actually did with it.
		const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:lv/1');
		const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

		// Let real anchors get created and appended (so `.download`, `.href` and
		// DOM attachment are genuine), but capture the one this call makes and
		// stop it from actually navigating the test page.
		const createdAnchors: HTMLAnchorElement[] = [];
		// oxlint-disable-next-line typescript/no-deprecated -- binding the method names all its overloads, the deprecated-tag one included; none is called with such a tag
		const realCreateElement = document.createElement.bind(document);
		vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
			const element = realCreateElement(tagName);
			if (tagName === 'a') createdAnchors.push(element as HTMLAnchorElement);
			return element;
		});
		const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

		await downloadVaultExport(api as never, new Date('2026-09-11T00:00:00Z'));

		expect(api.requestBlob).toHaveBeenCalledWith('/v1/vault/export');
		expect(createObjectURL).toHaveBeenCalledWith(blob);

		expect(createdAnchors).toHaveLength(1);
		const anchor = createdAnchors[0];
		expect(anchor.download).toBe('luminavault-export-2026-09-11.zip');
		expect(anchor.getAttribute('href')).toBe('blob:lv/1');
		expect(anchor.rel).toBe('noopener');
		// The anchor was really mounted into the document to make it clickable
		// in every browser, and really removed again afterward.
		expect(anchor.isConnected).toBe(false);

		expect(click).toHaveBeenCalledOnce();
		// A blob URL that is never revoked pins the entire archive in memory.
		expect(revokeObjectURL).toHaveBeenCalledWith('blob:lv/1');
	});

	it('still revokes the object URL and removes the anchor when triggering the download fails', async () => {
		const blob = new Blob(['PK'], { type: 'application/zip' });
		const api = { requestBlob: vi.fn().mockResolvedValue(blob) };

		const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
		vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:lv/2');

		const createdAnchors: HTMLAnchorElement[] = [];
		// oxlint-disable-next-line typescript/no-deprecated -- binding the method names all its overloads, the deprecated-tag one included; none is called with such a tag
		const realCreateElement = document.createElement.bind(document);
		vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
			const element = realCreateElement(tagName);
			if (tagName === 'a') createdAnchors.push(element as HTMLAnchorElement);
			return element;
		});
		// Simulate the click itself failing (e.g. a browser popup blocker) —
		// the blob was already fetched, so neither it nor the anchor node it
		// was attached to may be leaked.
		vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
			throw new Error('click blocked');
		});

		await expect(
			downloadVaultExport(api as never, new Date('2026-09-11T00:00:00Z'))
		).rejects.toThrow('click blocked');

		expect(revokeObjectURL).toHaveBeenCalledWith('blob:lv/2');
		expect(createdAnchors).toHaveLength(1);
		expect(createdAnchors[0].isConnected).toBe(false);
	});
});
