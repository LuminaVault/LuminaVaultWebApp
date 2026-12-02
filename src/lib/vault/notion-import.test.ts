import { describe, expect, it, vi } from 'vitest';
import { ApiClient } from '#lib/api/client.js';
import { APIError } from '#lib/api/errors.js';
import {
	importNotion,
	normalizeNotionReport,
	NOTION_MAX_ZIP_BYTES,
	notionColumnsByDatabase,
	notionImportErrorMessage,
	notionImportPath,
	notionLeftOut,
	validateNotionZip
} from './notion-import';

const errorBody = (message: string) =>
	new TextEncoder().encode(JSON.stringify({ error: { message } }));

describe('validateNotionZip', () => {
	it('accepts a .zip in any case, whatever the browser calls its type', () => {
		expect(validateNotionZip({ name: 'Export-1a2b.zip', size: 10 })).toBeNull();
		expect(validateNotionZip({ name: 'EXPORT.ZIP', size: NOTION_MAX_ZIP_BYTES })).toBeNull();
	});

	it('refuses anything else, an empty file and one over 200 MB', () => {
		expect(validateNotionZip({ name: 'notes.md', size: 10 })).toContain('not a .zip file');
		expect(validateNotionZip({ name: 'zip', size: 10 })).toContain('not a .zip file');
		expect(validateNotionZip({ name: 'export.zip', size: 0 })).toContain('empty');
		expect(validateNotionZip({ name: 'export.zip', size: NOTION_MAX_ZIP_BYTES + 1 })).toContain(
			'The limit is 200 MB'
		);
	});
});

describe('notionImportPath', () => {
	it('sends all three parameters, URL-encoded, with skip as the default', () => {
		const path = notionImportPath({ space: '  Work & Life/2026 ', dryRun: true });
		const [route, search] = path.split('?');
		expect(route).toBe('/v1/vault/import/notion');
		expect(search).not.toContain(' ');
		expect(search).not.toContain('&Life');
		// The server reads "+" as a plus sign, so a space goes as %20.
		expect(search).toContain('space=Work%20%26%20Life%2F2026');
		const query = new URLSearchParams(search);
		expect(query.get('space')).toBe('Work & Life/2026');
		expect(query.get('dryRun')).toBe('true');
		expect(query.get('onConflict')).toBe('skip');
		expect(
			new URLSearchParams(
				notionImportPath({ space: 'Notion', dryRun: false, onConflict: 'overwrite' }).split('?')[1]
			).toString()
		).toBe('space=Notion&dryRun=false&onConflict=overwrite');
	});
});

describe('importNotion', () => {
	it('posts the ZIP itself as application/zip and reads keys as sent', async () => {
		const request = vi.fn(async () => ({ dryRun: true, spaceSlug: 'notion', pages: 2 }));
		const zip = new Blob(['PK']);
		const report = await importNotion({ request } as never, zip, { space: 'Notion', dryRun: true });
		expect(request).toHaveBeenCalledWith(
			'/v1/vault/import/notion?space=Notion&dryRun=true&onConflict=skip',
			{
				method: 'POST',
				rawBody: zip,
				headers: { 'Content-Type': 'application/zip' },
				responseKeys: 'asIs',
				signal: undefined
			}
		);
		expect(report.pages).toBe(2);
		expect(report.files).toEqual([]);
	});

	it('reaches the wire as a raw body, not JSON, and keeps paths uncased', async () => {
		const fetchImpl = vi.fn<typeof fetch>(
			async () =>
				new Response(
					JSON.stringify({
						dryRun: false,
						spaceSlug: 'notion',
						files: [
							{
								entry: 'my_page 1a2b.md',
								savedPath: 'notion/my_page.md',
								kind: 'page',
								status: 'imported'
							}
						]
					})
				)
		);
		const api = new ApiClient({ baseUrl: 'https://api.test', fetchImpl });
		const zip = new Blob(['PK']);
		const report = await importNotion(api, zip, { space: 'Notion', dryRun: false });
		const [url, init] = fetchImpl.mock.calls[0];
		expect(url instanceof URL ? url.href : url).toBe(
			'https://api.test/v1/vault/import/notion?space=Notion&dryRun=false&onConflict=skip'
		);
		expect(init?.method).toBe('POST');
		expect(init?.body).toBe(zip);
		expect(new Headers(init?.headers).get('Content-Type')).toBe('application/zip');
		expect(report.files[0].entry).toBe('my_page 1a2b.md');
	});
});

describe('normalizeNotionReport', () => {
	it('fills nil slices and missing counts', () => {
		const report = normalizeNotionReport(
			// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a Go nil slice on the wire
			{ spaceSlug: 'notion', spaceId: '', links: null, views: null, warnings: null } as never,
			true
		);
		expect(report.dryRun).toBe(true);
		expect(report.spaceId).toBeUndefined();
		expect(report.links).toEqual({ resolved: 0, external: 0, unresolved: 0, unresolvedList: [] });
		expect(report.views).toEqual([]);
		expect(report.warnings).toEqual([]);
		expect(report.written).toBe(0);
	});
});

describe('notionImportErrorMessage', () => {
	it.each([400, 413, 507])('shows the server’s own words on %i', (status) => {
		expect(
			notionImportErrorMessage(APIError.httpError(status, errorBody('more than 5,000 notes')))
		).toBe('more than 5,000 notes');
	});

	it('falls back to the shared message elsewhere', () => {
		expect(notionImportErrorMessage(APIError.httpError(500, errorBody('pq: boom')))).not.toBe(
			'pq: boom'
		);
		expect(notionImportErrorMessage(APIError.networkFailure(new Error('offline')))).toBe('offline');
		expect(notionImportErrorMessage(APIError.unauthorized())).toBe(
			'Session expired. Please sign in again.'
		);
		expect(notionImportErrorMessage(APIError.httpError(400, new Uint8Array()))).toBeTruthy();
		expect(notionImportErrorMessage('nope')).toBe('Could not import the Notion export.');
	});
});

describe('report helpers', () => {
	it('groups left-out files by reason and ignores the ones that went in', () => {
		const groups = notionLeftOut([
			{ entry: 'a.md', kind: 'page', status: 'imported' },
			{ entry: 'b.md', kind: 'page', status: 'planned' },
			{ entry: 'movie.mp4', kind: 'attachment', status: 'tooLarge' },
			{ entry: 'c.md', kind: 'page', status: 'exists' },
			{ entry: 'big.psd', kind: 'attachment', status: 'tooLarge' }
		]);
		expect(groups).toEqual([
			{ status: 'tooLarge', label: 'Too large', entries: ['movie.mp4', 'big.psd'] },
			{ status: 'exists', label: 'Already in the vault (kept yours)', entries: ['c.md'] }
		]);
	});

	it('groups columns by database in first-seen order', () => {
		expect(
			notionColumnsByDatabase([
				{ database: 'Tasks', name: 'Status', type: 'select' },
				{ database: 'Books', name: 'Rating', type: 'number' },
				{ database: 'Tasks', name: 'Due', type: 'date' }
			])
		).toEqual([
			{
				database: 'Tasks',
				columns: [
					{ name: 'Status', type: 'select' },
					{ name: 'Due', type: 'date' }
				]
			},
			{ database: 'Books', columns: [{ name: 'Rating', type: 'number' }] }
		]);
	});
});
