import { describe, expect, it } from 'vitest';
import { closestNamed, directPaths, searchName } from './image-paths';

const note = { path: 'work/plans/q3.md', spaceId: 'space-work' };
const link = (target: string) => ({ target, embed: false });
const embed = (target: string) => ({ target, embed: true });

describe('directPaths', () => {
	it('reads a link from the note first, then from the root', () => {
		expect(directPaths(link('img/a.png'), note)).toEqual(['work/plans/img/a.png', 'img/a.png']);
		expect(directPaths(link('../files/a.png'), note)).toEqual(['work/files/a.png']);
		expect(directPaths(link('/files/a.png'), note)).toEqual(['files/a.png']);
	});

	it('reads an embed with a folder from the root first', () => {
		expect(directPaths(embed('img/a.png'), note)).toEqual(['img/a.png', 'work/plans/img/a.png']);
	});

	it('has nothing to try for a bare embed: it can be in any folder', () => {
		expect(directPaths(embed('a.png'), note)).toEqual([]);
	});

	it('never leaves the vault, and never returns a ".."', () => {
		expect(directPaths(link('../../../../me/export.png'), note)).toEqual([]);
		expect(directPaths(link('../../../a.png'), note)).toEqual([]);
		for (const target of ['a/../../b.png', './../x/../b.png', '..//b.png', '/../b.png']) {
			for (const path of directPaths(link(target), note)) {
				expect(path.split('/')).not.toContain('..');
			}
		}
	});

	it('skips names the server refuses and files that are not images', () => {
		expect(directPaths(link('a?b.png'), note)).toEqual([]);
		expect(directPaths(link('..\\..\\me.png'), note)).toEqual([]);
		expect(directPaths(link('secret.md'), note)).toEqual([]);
	});
});

describe('searchName', () => {
	it('is the file name, as it would have been stored', () => {
		expect(searchName('deep/Pasted image 1.png')).toBe('Pasted image 1.png');
		expect(searchName('Shot (1).png')).toBe('Shot 1.png');
		expect(searchName('notes.md')).toBeNull();
		expect(searchName('???.png')).toBeNull();
	});
});

describe('closestNamed', () => {
	const at = (path: string, spaceId?: string) => ({ path, spaceId });

	it('prefers the folder, then the Space, then any', () => {
		const any = at('zoo/a.png', 'space-zoo');
		const space = at('work/a.png', 'space-work');
		const folder = at('work/plans/a.png', 'space-work');
		expect(closestNamed([any, space, folder], 'a.png', note)).toBe(folder);
		expect(closestNamed([any, space], 'a.png', note)).toBe(space);
		expect(closestNamed([any], 'A.PNG', note)).toBe(any);
	});

	it('takes whole names only', () => {
		expect(closestNamed([at('work/plans/my-a.png')], 'a.png', note)).toBeNull();
	});
});
