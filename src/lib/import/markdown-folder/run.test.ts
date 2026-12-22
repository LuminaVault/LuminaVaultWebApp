import { describe, expect, it, vi } from 'vitest';
import { planImport, type SourceFile } from './plan';
import {
	runImport,
	type BulkRequest,
	type BulkResponse,
	type ImportProgress,
	type RunOptions
} from './run';

function file(path: string): SourceFile {
	return { path, size: 5, read: async () => `# ${path}` };
}

/** Answers like the server: every file imported at its slugged path. */
function server(
	statusFor: (path: string) => BulkResponse['files'][number]['status'] = () => 'imported'
) {
	return vi.fn(async (body: BulkRequest): Promise<BulkResponse> => {
		const slug = body.space.toLowerCase();
		const files = body.files.map((f) => ({
			path: f.path,
			savedPath: `${slug}/${f.path.toLowerCase()}`,
			status: statusFor(f.path)
		}));
		return {
			spaceID: `id-${slug}`,
			spaceSlug: slug,
			imported: files.filter((f) => f.status === 'imported').length,
			skipped: 0,
			failed: 0,
			files
		};
	});
}

const putImage = vi.fn(async (): Promise<'added' | 'existing'> => 'added');

describe('runImport', () => {
	const plan = planImport('Vault', [file('Lore/a.md'), file('Lore/b.md'), file('Root.md')]);

	it('sends one request per Space batch with the conflict choice and the file contents', async () => {
		const post = server();
		const report = await runImport(plan, { onConflict: 'skip', putImage, post });

		expect(post).toHaveBeenCalledTimes(2);
		expect(post.mock.calls[0][0]).toEqual({
			space: 'Lore',
			onConflict: 'skip',
			files: [
				{ path: 'a.md', content: '# Lore/a.md' },
				{ path: 'b.md', content: '# Lore/b.md' }
			]
		});
		expect(post.mock.calls[1][0].space).toBe('Vault');
		expect(report.stopped).toBeUndefined();
		expect(report.spaces).toEqual([
			{ name: 'Lore', slug: 'lore', spaceID: 'id-lore', counts: { imported: 2 } },
			{ name: 'Vault', slug: 'vault', spaceID: 'id-vault', counts: { imported: 1 } }
		]);
		expect(report.files.map((f) => f.path)).toEqual(['Lore/a.md', 'Lore/b.md', 'Root.md']);
	});

	it('counts each status the server reports', async () => {
		const post = server((p) => (p === 'a.md' ? 'exists' : 'unchanged'));
		const report = await runImport(plan, { onConflict: 'skip', putImage, post });
		expect(report.spaces[0].counts).toEqual({ exists: 1, unchanged: 1 });
	});

	it('reports progress before each batch and at the end', async () => {
		const seen: number[] = [];
		await runImport(plan, {
			onConflict: 'skip',
			putImage,
			post: server(),
			onProgress: (p) => seen.push(p.done)
		});
		expect(seen).toEqual([0, 2, 3]);
	});

	it('stops between batches when cancelled, keeping what already landed', async () => {
		const controller = new AbortController();
		const post = server();
		post.mockImplementationOnce(async (body) => {
			controller.abort();
			return server()(body);
		});
		const report = await runImport(plan, {
			onConflict: 'skip',
			putImage,
			post,
			signal: controller.signal
		});

		expect(post).toHaveBeenCalledTimes(1);
		expect(report.stopped).toEqual({ reason: 'cancelled' });
		expect(report.files).toHaveLength(2);
	});

	it('waits out a rate limit and retries the same batch', async () => {
		const post = server();
		post.mockRejectedValueOnce({ kind: 'rateLimited', retryAfter: 7 });
		const sleep = vi.fn(async () => {});
		const report = await runImport(plan, { onConflict: 'skip', putImage, post, sleep });

		expect(sleep).toHaveBeenCalledWith(7_000);
		expect(post).toHaveBeenCalledTimes(3);
		expect(report.stopped).toBeUndefined();
	});

	it('stops with a readable reason on any other failure', async () => {
		const post = server();
		post.mockRejectedValueOnce({ kind: 'httpError', statusCode: 507, data: new Uint8Array() });
		const report = await runImport(plan, { onConflict: 'skip', putImage, post });

		expect(report.stopped).toEqual({ reason: 'error', message: 'The vault is out of storage.' });
		expect(report.files).toHaveLength(0);
	});

	describe('images', () => {
		const withImages = planImport('Vault', [
			file('Lore/a.md'),
			file('Lore/one.png'),
			file('Lore/two.png'),
			file('Root.md'),
			file('three.png')
		]);

		it('sends each after the notes, to the Space the server made', async () => {
			const put = vi
				.fn<RunOptions['putImage']>()
				.mockResolvedValueOnce('added')
				.mockResolvedValueOnce('existing')
				.mockResolvedValue('added');
			const seen: ImportProgress[] = [];
			const report = await runImport(withImages, {
				onConflict: 'skip',
				post: server(),
				putImage: put,
				onProgress: (p) => seen.push(p)
			});
			expect(put.mock.calls.map(([image, space, replace]) => [image.name, space, replace])).toEqual(
				[
					['one.png', 'id-lore', false],
					['two.png', 'id-lore', false],
					['three.png', 'id-vault', false]
				]
			);
			expect(report.images).toEqual({ added: 2, existing: 1, failed: [] });
			expect(seen.at(-1)).toEqual({ done: 5, total: 5, space: '' });
		});

		it('goes on past one the server refuses, waits when busy, stops when storage is full', async () => {
			const put = vi
				.fn<RunOptions['putImage']>()
				.mockRejectedValueOnce({ kind: 'httpError', statusCode: 415, data: new Uint8Array() })
				.mockRejectedValueOnce({ kind: 'rateLimited', retryAfter: 9 })
				.mockResolvedValueOnce('added')
				.mockRejectedValueOnce({ kind: 'httpError', statusCode: 507, data: new Uint8Array() });
			const sleep = vi.fn(async () => {});
			const report = await runImport(withImages, {
				onConflict: 'overwrite',
				post: server(),
				putImage: put,
				sleep
			});
			expect(sleep).toHaveBeenCalledWith(9_000);
			expect(put.mock.calls[0][2]).toBe(true);
			expect(report.images).toEqual({ added: 1, existing: 0, failed: ['Lore/one.png'] });
			expect(report.stopped).toEqual({ reason: 'error', message: 'The vault is out of storage.' });
		});

		it('does not send what is already there, unless it is to be replaced', async () => {
			const put = vi.fn<RunOptions['putImage']>().mockResolvedValue('added');
			const storedImages = vi.fn(async (slug: string) =>
				slug === 'lore' ? new Set(['one.png']) : new Set<string>()
			);
			const options = { post: server(), putImage: put, storedImages };
			const kept = await runImport(withImages, { ...options, onConflict: 'skip' });
			expect(put.mock.calls.map(([image]) => image.name)).toEqual(['two.png', 'three.png']);
			expect(kept.images).toEqual({ added: 2, existing: 1, failed: [] });

			storedImages.mockClear();
			const replaced = await runImport(withImages, { ...options, onConflict: 'overwrite' });
			expect(storedImages).not.toHaveBeenCalled();
			expect(replaced.images.added).toBe(3);
		});

		it('outlasts a one-minute limit when the server does not say how long', async () => {
			let waited = 0;
			const put = vi.fn<RunOptions['putImage']>().mockResolvedValue('added');
			for (let i = 0; i < 5; i++) put.mockRejectedValueOnce({ kind: 'rateLimited' });
			const report = await runImport(withImages, {
				onConflict: 'skip',
				post: server(),
				putImage: put,
				sleep: async (ms) => void (waited += ms)
			});
			expect(waited).toBeGreaterThan(60_000);
			expect(report.stopped).toBeUndefined();
			expect(report.images.added).toBe(3);
		});

		it('stops at once when cancelled during a wait', async () => {
			const controller = new AbortController();
			const put = vi.fn<RunOptions['putImage']>().mockRejectedValue({ kind: 'rateLimited' });
			const waits: boolean[] = [];
			const report = await runImport(withImages, {
				onConflict: 'skip',
				post: server(),
				putImage: put,
				signal: controller.signal,
				onProgress: (p) => waits.push(p.waiting ?? false),
				sleep: () => {
					controller.abort();
					return new Promise(() => {});
				}
			});
			expect(put).toHaveBeenCalledTimes(1);
			expect(waits.at(-1)).toBe(true);
			expect(report.stopped).toEqual({ reason: 'cancelled' });
		});
	});
});
