/**
 * What a save reports back, so "Connects to N" has something to ask about.
 *
 * Kept apart from `capture.test.ts` because these need the session's API
 * client replaced, and that file deliberately tests the pure pieces with
 * nothing mocked.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

const { request, ingestFile, peekGuidedStartSnapshot } = vi.hoisted(() => ({
	request: vi.fn(),
	ingestFile: vi.fn(),
	peekGuidedStartSnapshot: vi.fn()
}));

vi.mock('#lib/stores/session.svelte.js', () => ({
	session: { api: { request }, activeVaultId: 'vault-1' }
}));
vi.mock('#lib/ingest/ingest.js', () => ({ ingestFile }));
vi.mock('#lib/onboarding/guided-start.svelte.js', () => ({ peekGuidedStartSnapshot }));

import { captureFile, captureNote, markNoteProcessed, relatedCount } from './capture';

afterEach(() => {
	request.mockReset();
	ingestFile.mockReset();
	peekGuidedStartSnapshot.mockReset();
});

const UPLOADED = { path: 'inbox/x.md', size: 4, contentType: 'text/markdown', sha256: 'a' };

/**
 * `processed=true` hides a note from Sync & Learn. iOS always sends it; the
 * web sends it only once onboarding's step 2 has latched, because step 2
 * refuses to start with nothing pending.
 */
describe('processed follows the Sync & Learn latch', () => {
	it('marks the note processed once firstKBCompileCompleted has latched', async () => {
		peekGuidedStartSnapshot.mockReturnValue({
			firstCaptureCompleted: true,
			firstKBCompileCompleted: true,
			firstQueryCompleted: false
		});
		request.mockResolvedValue(UPLOADED);

		await captureNote('After onboarding');

		expect(peekGuidedStartSnapshot).toHaveBeenCalledWith('vault-1');
		const url = request.mock.calls[0][0] as string;
		expect(url).toContain('processed=true');
		expect(url).toContain('note=true');
	});

	it('leaves the note pending while the latch is false', async () => {
		peekGuidedStartSnapshot.mockReturnValue({
			firstCaptureCompleted: true,
			firstKBCompileCompleted: false,
			firstQueryCompleted: false
		});
		request.mockResolvedValue(UPLOADED);

		await captureNote('Mid onboarding');

		const url = request.mock.calls[0][0] as string;
		expect(url).not.toContain('processed');
		expect(url).toContain('note=true');
	});

	it('leaves the note pending while the latch is unknown', async () => {
		peekGuidedStartSnapshot.mockReturnValue(null);
		request.mockResolvedValue(UPLOADED);

		await captureNote('Before the first onboarding read');

		expect(request.mock.calls[0][0]).not.toContain('processed');
	});

	it('counts only a real true', () => {
		expect(markNoteProcessed({ firstKBCompileCompleted: true })).toBe(true);
		expect(markNoteProcessed({ firstKBCompileCompleted: false })).toBe(false);
		expect(markNoteProcessed(null)).toBe(false);
		expect(markNoteProcessed(undefined)).toBe(false);
	});
});

describe('captureNote', () => {
	it('flags the upload as a note and returns the memory the server wrote', async () => {
		request.mockResolvedValue({
			path: 'inbox/x.md',
			size: 4,
			contentType: 'text/markdown',
			sha256: 'a',
			memoryId: 'mem-1'
		});

		const result = await captureNote('Dentist moved to Thursday');

		expect(result.memoryId).toBe('mem-1');
		expect(result.path).toMatch(/^inbox\/.*dentist-moved-to-thursday\.md$/);
		const [url, options] = request.mock.calls[0];
		expect(url).toContain('note=true');
		// `processed` would hide the note from Sync & Learn, and guided step 2
		// refuses to start with nothing pending.
		expect(url).not.toContain('processed');
		expect(options).toMatchObject({ method: 'POST', rawBody: 'Dentist moved to Thursday' });
	});

	it('returns no memoryId when the server did not write one', async () => {
		request.mockResolvedValue({ path: 'inbox/x.md', size: 4, contentType: 'x', sha256: 'a' });
		const result = await captureNote('A thought');
		expect(result).not.toHaveProperty('memoryId');
	});

	it('tolerates an empty response body', async () => {
		request.mockResolvedValue(undefined);
		const result = await captureNote('A thought');
		expect(result.memoryId).toBeUndefined();
	});
});

describe('captureFile', () => {
	it('passes a memoryId through from a raw upload, when there is one', async () => {
		ingestFile.mockRejectedValue({ kind: 'httpError', statusCode: 501, data: new Uint8Array() });
		request.mockResolvedValue({
			path: 'inbox/x.md',
			size: 1,
			contentType: 'text/markdown',
			sha256: 'a',
			memoryId: 'mem-2'
		});

		const result = await captureFile(new File(['# hi'], 'notes.md'));

		expect(result).toMatchObject({ enriched: false, memoryId: 'mem-2' });
		expect(request.mock.calls[0][0]).not.toContain('note=true');
	});

	it('has no memoryId for an ingested file', async () => {
		ingestFile.mockResolvedValue(undefined);
		const result = await captureFile(new File(['x'], 'photo.png'));
		expect(result).toEqual({ enriched: true });
	});
});

describe('relatedCount', () => {
	it('counts the neighbours the server found', async () => {
		request.mockResolvedValue({ memoryId: 'mem-1', items: [{ id: 'a' }, { id: 'b' }] });
		await expect(relatedCount('mem-1')).resolves.toBe(2);
		expect(request).toHaveBeenCalledWith('/v1/memory/mem-1/related?limit=5');
	});

	it('reads a failure as nothing connected, never as a failed save', async () => {
		request.mockRejectedValue(new Error('boom'));
		await expect(relatedCount('mem-1')).resolves.toBe(0);
	});
});
