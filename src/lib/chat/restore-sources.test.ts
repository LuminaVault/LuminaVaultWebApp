import { describe, expect, it } from 'vitest';
import { restoreSources } from './restore-sources';

const memory = (id: string) => ({ id, content: `memory ${id}` });

describe('restoring chat sources on reload', () => {
	it('gives each answer back its memories, fetching each memory once', async () => {
		const fetched: string[] = [];
		const result = await restoreSources(
			[
				{ id: 'a1', sourceMemoryIDs: ['m1', 'm2'] },
				{ id: 'u1', sourceMemoryIDs: [] },
				{ id: 'a2', sourceMemoryIDs: ['m2'] }
			],
			async (id) => {
				fetched.push(id);
				return memory(id);
			}
		);
		expect(result.get('a1')?.map((s) => s.id)).toEqual(['m1', 'm2']);
		expect(result.get('a2')?.map((s) => s.id)).toEqual(['m2']);
		expect(result.has('u1')).toBe(false);
		expect(fetched.sort()).toEqual(['m1', 'm2']);
	});

	it('leaves out a memory that has since been deleted', async () => {
		const result = await restoreSources(
			[{ id: 'a1', sourceMemoryIDs: ['gone', 'kept'] }],
			async (id) => {
				if (id === 'gone') throw new Error('404');
				return memory(id);
			}
		);
		expect(result.get('a1')?.map((s) => s.id)).toEqual(['kept']);
	});

	it('caps the fetches and keeps the newest answers', async () => {
		const fetched: string[] = [];
		await restoreSources(
			[
				{ id: 'old', sourceMemoryIDs: ['o1', 'o2'] },
				{ id: 'new', sourceMemoryIDs: ['n1', 'n2'] }
			],
			async (id) => {
				fetched.push(id);
				return memory(id);
			},
			2
		);
		expect(fetched.sort()).toEqual(['n1', 'n2']);
	});
});
