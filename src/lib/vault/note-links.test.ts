import { describe, expect, it } from 'vitest';
import { groupNoteLinks } from './note-links';
import type { VaultLinks } from '#lib/parity/types.js';

const base = { sourceLine: 1, resolutionState: 'resolved' as const };

function links(partial: Partial<VaultLinks>): VaultLinks {
	return {
		vaultFileID: '00000000-0000-0000-0000-000000000001',
		path: 'notes/dentist.md',
		outgoing: [],
		incoming: [],
		...partial
	};
}

describe('groupNoteLinks', () => {
	it('lists each linking note once, counting repeats, sorted by path', () => {
		const groups = groupNoteLinks(
			links({
				incoming: [
					{
						...base,
						sourcePath: 'journal/2026-11-02.md',
						rawTarget: 'dentist',
						targetSlug: 'dentist'
					},
					{ ...base, sourcePath: 'health/teeth.md', rawTarget: 'dentist', targetSlug: 'dentist' },
					{ ...base, sourcePath: 'health/teeth.md', rawTarget: 'Dentist', targetSlug: 'dentist' }
				]
			})
		);
		expect(groups.linkedFrom).toEqual([
			{ path: 'health/teeth.md', label: 'health/teeth.md', count: 2 },
			{ path: 'journal/2026-11-02.md', label: 'journal/2026-11-02.md', count: 1 }
		]);
	});

	it('splits outgoing links into notes that exist and ones not written yet', () => {
		const groups = groupNoteLinks(
			links({
				outgoing: [
					{
						...base,
						rawTarget: 'insurance',
						targetSlug: 'insurance',
						targetPath: 'admin/insurance.md'
					},
					{
						...base,
						rawTarget: 'Floss routine',
						targetSlug: 'floss-routine',
						resolutionState: 'unresolved' as const
					},
					{
						...base,
						rawTarget: 'floss routine',
						targetSlug: 'floss-routine',
						resolutionState: 'unresolved' as const
					}
				]
			})
		);
		expect(groups.linksTo).toEqual([
			{ path: 'admin/insurance.md', label: 'admin/insurance.md', count: 1 }
		]);
		expect(groups.unresolved).toEqual([{ path: null, label: 'Floss routine', count: 2 }]);
	});

	it('drops self-links and incoming rows without a source path', () => {
		const groups = groupNoteLinks(
			links({
				incoming: [
					{ ...base, sourcePath: 'notes/dentist.md', rawTarget: 'dentist', targetSlug: 'dentist' },
					{ ...base, rawTarget: 'dentist', targetSlug: 'dentist' }
				],
				outgoing: [
					{ ...base, rawTarget: 'dentist', targetSlug: 'dentist', targetPath: 'notes/dentist.md' }
				]
			})
		);
		expect(groups).toEqual({ linkedFrom: [], linksTo: [], unresolved: [] });
	});
});
