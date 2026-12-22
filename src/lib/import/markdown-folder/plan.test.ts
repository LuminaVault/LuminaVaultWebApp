import { describe, expect, it } from 'vitest';
import {
	batches,
	MAX_NOTE_BYTES,
	planImport,
	sourceFilesFromPicker,
	type SourceFile
} from './plan';
import { MAX_IMAGE_BYTES } from '#lib/vault/image-upload.js';
import { spaceSlug } from './slug';

function file(path: string, size = 10): SourceFile {
	return { path, size, read: async () => `# ${path}` };
}

describe('planImport', () => {
	it('makes each top-level folder a Space and the root a Space named after the vault', () => {
		const plan = planImport('My Vault', [
			file('Lore/The Last Light.md'),
			file('Lore/People/Ada.md'),
			file('Journal/2024-01-01.md'),
			file('Welcome.md')
		]);

		expect(plan.spaces.map((s) => [s.name, s.slug, s.isRoot, s.files.length])).toEqual([
			['Journal', 'journal', false, 1],
			['Lore', 'lore', false, 2],
			['My Vault', 'my-vault', true, 1]
		]);
		const lore = plan.spaces[1];
		expect(lore.files.map((f) => [f.pathInSpace, f.savedPath])).toEqual([
			['People/Ada.md', 'lore/people/ada.md'],
			['The Last Light.md', 'lore/the-last-light.md']
		]);
		expect(plan.noteCount).toBe(4);
	});

	it('leaves out app state, attachments, empty and huge files, and says why', () => {
		const plan = planImport('V', [
			file('.obsidian/workspace.json'),
			file('.trash/old.md'),
			file('Lore/.draft.md'),
			file('Attachments/map.png'),
			file('Board.canvas'),
			file('Empty.md', 0),
			file('Export.md', MAX_NOTE_BYTES + 1),
			file('Notes/keep.txt'),
			file('Notes/keep2.markdown')
		]);

		expect(Object.fromEntries(plan.skipped.map((s) => [s.path, s.reason]))).toEqual({
			'.obsidian/workspace.json': 'hidden',
			'.trash/old.md': 'hidden',
			'Lore/.draft.md': 'hidden',
			'Board.canvas': 'attachment',
			'Empty.md': 'empty',
			'Export.md': 'too-large'
		});
		expect(plan.noteCount).toBe(2);
	});

	const places = (files: SourceFile[]) =>
		planImport('V', files).images.map((i) => [i.source.path, i.name, i.slug]);

	it('keeps images, under the name notes look for', () => {
		const plan = planImport('V', [
			file('Lore/Shot (1).png'),
			file('Lore/map.PNG'),
			file('Lore/sub/Map.png'),
			file('Lore/🚀.png'),
			file('Lore/a.md'),
			file('big.jpg', MAX_IMAGE_BYTES + 1),
			file('empty.gif', 0),
			file('drawing.svg'),
			file('.trash/old.png')
		]);
		expect(plan.images.map((i) => [i.source.path, i.name, i.slug])).toEqual([
			['Lore/Shot (1).png', 'Shot 1.png', 'lore'],
			['Lore/map.PNG', 'map.PNG', 'lore']
		]);
		expect(Object.fromEntries(plan.skipped.map((s) => [s.path, s.reason]))).toEqual({
			'Lore/sub/Map.png': 'image-clash',
			'Lore/🚀.png': 'image-name',
			'big.jpg': 'image-too-large',
			'empty.gif': 'empty',
			'drawing.svg': 'attachment',
			'.trash/old.png': 'hidden'
		});
	});

	it('sends an image to the Space of its folder, or of the vault when that has no notes', () => {
		const files = [file('Attachments/a.png'), file('Lore/b.png'), file('Lore/n.md')];
		expect(places([...files, file('Home.md')])).toEqual([
			['Attachments/a.png', 'a.png', spaceSlug('V')],
			['Lore/b.png', 'b.png', 'lore']
		]);
		expect(places(files)).toEqual([
			['Attachments/a.png', 'a.png', 'lore'],
			['Lore/b.png', 'b.png', 'lore']
		]);
	});

	it('keeps one name in two Spaces: each has its own file', () => {
		const files = ['Art/n.md', 'Art/pic.png', 'Lore/n.md', 'Lore/pic.png'];
		expect(places(files.map((path) => file(path)))).toEqual([
			['Art/pic.png', 'pic.png', 'art'],
			['Lore/pic.png', 'pic.png', 'lore']
		]);
	});

	it('keeps the first of two names that slugify alike, in path order', () => {
		const plan = planImport('V', [file('Lore/the last light.md'), file('Lore/The Last Light.md')]);

		expect(plan.collisions).toEqual([
			{
				savedPath: 'lore/the-last-light.md',
				kept: 'Lore/The Last Light.md',
				dropped: ['Lore/the last light.md']
			}
		]);
		expect(plan.spaces[0].files).toHaveLength(1);
	});

	it('merges folders that land in the same Space and names them', () => {
		const plan = planImport('V', [file('Lore/a.md'), file('lore/b.md'), file('LORE!/c.md')]);

		expect(plan.spaces).toHaveLength(1);
		expect(plan.spaces[0].name).toBe('LORE!');
		expect(plan.spaces[0].mergedFrom).toEqual(['LORE!', 'Lore', 'lore']);
		expect(plan.spaces[0].files).toHaveLength(3);
	});
});

describe('batches', () => {
	const planned = (n: number, size: number) =>
		Array.from({ length: n }, (_, i) => ({
			source: file(`f${i}.md`, size),
			pathInSpace: `f${i}.md`,
			savedPath: `s/f${i}.md`
		}));

	it('cuts by file count', () => {
		expect(batches(planned(5, 1), 2, 1_000).map((b) => b.length)).toEqual([2, 2, 1]);
	});

	it('cuts by bytes, and never leaves a batch empty for one big file', () => {
		expect(batches(planned(4, 60), 10, 100).map((b) => b.length)).toEqual([1, 1, 1, 1]);
		expect(batches(planned(1, 500), 10, 100).map((b) => b.length)).toEqual([1]);
	});
});

describe('sourceFilesFromPicker', () => {
	it('takes the vault name from the picked folder and drops it from every path', async () => {
		const make = (relative: string) => {
			const f = new File(['x'], relative.split('/').at(-1)!);
			Object.defineProperty(f, 'webkitRelativePath', { value: relative });
			return f;
		};
		const { vaultName, files } = sourceFilesFromPicker([
			make('Second Brain/Lore/a.md'),
			make('Second Brain/b.md')
		]);

		expect(vaultName).toBe('Second Brain');
		expect(files.map((f) => f.path)).toEqual(['Lore/a.md', 'b.md']);
		await expect(files[0].read()).resolves.toBe('x');
	});
});
