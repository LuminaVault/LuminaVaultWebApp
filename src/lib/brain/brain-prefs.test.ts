import { describe, expect, it } from 'vitest';
import { PREFS_KEY, loadPrefs, savePrefs, type PrefsStorage } from './brain-prefs';
import { defaultFilters } from './graph-model';

function memoryStorage(seed: Record<string, string> = {}): PrefsStorage & {
	data: Record<string, string>;
} {
	const data = { ...seed };
	return {
		data,
		getItem: (key) => (key in data ? data[key] : null),
		setItem: (key, value) => {
			data[key] = value;
		}
	};
}

describe('brain prefs', () => {
	it('uses the key lv_brain_prefs_v1', () => {
		expect(PREFS_KEY).toBe('lv_brain_prefs_v1');
	});

	it('falls back to the defaults when nothing is stored', () => {
		expect(loadPrefs(memoryStorage())).toEqual({ filters: defaultFilters(), view: null });
	});

	it('round-trips filters and the view', () => {
		const storage = memoryStorage();
		const filters = defaultFilters();
		filters.links.tag = false;
		filters.links.similar = true;
		filters.showOrphans = false;
		filters.colourBy = 'author';
		savePrefs({ filters, view: '3d' }, storage);
		expect(loadPrefs(storage)).toEqual({ filters, view: '3d' });
	});

	it('never stores the vault set, which lives in the URL', () => {
		const storage = memoryStorage();
		const filters = { ...defaultFilters(), vaults: new Set(['V1']) };
		savePrefs({ filters, view: null }, storage);
		expect(storage.data[PREFS_KEY]).not.toContain('V1');
		expect(loadPrefs(storage).filters.vaults).toBeNull();
	});

	it('falls back to the defaults on corrupted JSON', () => {
		const storage = memoryStorage({ [PREFS_KEY]: '{"filters": {"links": ' });
		expect(loadPrefs(storage)).toEqual({ filters: defaultFilters(), view: null });
	});

	it('falls back to the defaults when getItem throws', () => {
		const storage: PrefsStorage = {
			getItem: () => {
				throw new Error('SecurityError');
			},
			setItem: () => {}
		};
		expect(loadPrefs(storage)).toEqual({ filters: defaultFilters(), view: null });
	});

	it('swallows a setItem that throws', () => {
		const storage: PrefsStorage = {
			getItem: () => null,
			setItem: () => {
				throw new Error('QuotaExceededError');
			}
		};
		expect(() => savePrefs({ filters: defaultFilters(), view: '2d' }, storage)).not.toThrow();
	});

	it('ignores unknown link kinds and keeps defaults for missing ones', () => {
		const storage = memoryStorage({
			[PREFS_KEY]: JSON.stringify({
				filters: { links: { tag: false, wormhole: true, similar: 'yes' }, colourBy: 'mood' },
				view: '4d'
			})
		});
		const { filters, view } = loadPrefs(storage);
		const expected = defaultFilters();
		expected.links.tag = false;
		expect(filters).toEqual(expected);
		expect(Object.keys(filters.links)).not.toContain('wormhole');
		expect(view).toBeNull();
	});

	it('works without any storage at all', () => {
		expect(loadPrefs(null)).toEqual({ filters: defaultFilters(), view: null });
		expect(() => savePrefs({ filters: defaultFilters(), view: null }, null)).not.toThrow();
	});

	it('neither stores nor restores whether the filter sheet was open', () => {
		const storage = memoryStorage({
			[PREFS_KEY]: JSON.stringify({ filters: {}, panelOpen: true })
		});
		expect(loadPrefs(storage)).toEqual({ filters: defaultFilters(), view: null });
		savePrefs({ filters: defaultFilters(), view: '2d' }, storage);
		expect(storage.data[PREFS_KEY]).not.toContain('panelOpen');
	});
});
