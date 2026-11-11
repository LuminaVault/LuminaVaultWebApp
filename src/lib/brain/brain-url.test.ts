import { describe, expect, it } from 'vitest';
import { brainSearch, readBrainURL } from './brain-url';

const q = (text: string) => new URLSearchParams(text);

describe('brain URL', () => {
	it('reads the defaults from a bare URL', () => {
		expect(readBrainURL(q(''))).toEqual({ view: '2d', focus: null, depth: 1, vaults: null });
	});

	it('reads every parameter and clamps the depth', () => {
		expect(readBrainURL(q('view=3d&focus=ABC&depth=7&vaults=V1,V2,V1'))).toEqual({
			view: '3d',
			focus: 'ABC',
			depth: 3,
			vaults: ['V1', 'V2']
		});
		expect(readBrainURL(q('depth=nope')).depth).toBe(1);
		expect(readBrainURL(q('view=4d&vaults=')).view).toBe('2d');
		expect(readBrainURL(q('vaults=')).vaults).toBeNull();
	});

	it('writes defaults as absent parameters and keeps foreign ones', () => {
		expect(brainSearch(q('view=3d&x=1'), { view: '2d' })).toBe('x=1');
		expect(brainSearch(q(''), { vaults: ['V1'] })).toBe('vaults=V1');
		expect(brainSearch(q('vaults=V1'), { vaults: null })).toBe('');
	});

	it('drops the depth with the focus', () => {
		expect(brainSearch(q('focus=ABC'), { depth: 2 })).toBe('focus=ABC&depth=2');
		expect(brainSearch(q('focus=ABC&depth=2'), { focus: null })).toBe('');
	});

	it('uppercases hand-typed vault ids, the way the server writes them', () => {
		expect(readBrainURL(q('vaults=abc-1,ABC-1,def-2')).vaults).toEqual(['ABC-1', 'DEF-2']);
	});

	it('falls back to the stored view only when the URL names none', () => {
		expect(readBrainURL(q(''), '3d').view).toBe('3d');
		expect(readBrainURL(q('view=2d'), '3d').view).toBe('2d');
		expect(readBrainURL(q('view=3d'), '2d').view).toBe('3d');
		expect(readBrainURL(q('view=4d'), '3d').view).toBe('3d');
	});

	it('leaves an explicit view alone when something else changes', () => {
		expect(brainSearch(q('view=2d'), { vaults: ['V1'] })).toBe('view=2d&vaults=V1');
		expect(brainSearch(q('view=2d'), { view: '2d' })).toBe('');
	});
});
