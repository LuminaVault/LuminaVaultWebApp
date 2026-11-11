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
		expect(loadPrefs(memoryStorage())).toEqual({ filters: defaultFilters(), panelOpen: false });
	});

	it('round-trips filters and the panel state', () => {
		const storage = memoryStorage();
		const filters = defaultFilters();
		filters.links.tag = false;
		filters.links.similar = true;
		filters.showOrphans = false;
		filters.colourBy = 'author';
		savePrefs({ filters, panelOpen: true }, storage);
		expect(loadPrefs(storage)).toEqual({ filters, panelOpen: true });
	});

	it('never stores the vault set, which lives in the URL', () => {
		const storage = memoryStorage();
		const filters = { ...defaultFilters(), vaults: new Set(['V1']) };
		savePrefs({ filters, panelOpen: false }, storage);
		expect(storage.data[PREFS_KEY]).not.toContain('V1');
		expect(loadPrefs(storage).filters.vaults).toBeNull();
	});

	it('falls back to the defaults on corrupted JSON', () => {
		const storage = memoryStorage({ [PREFS_KEY]: '{"filters": {"links": ' });
		expect(loadPrefs(storage)).toEqual({ filters: defaultFilters(), panelOpen: false });
	});

	it('falls back to the defaults when getItem throws', () => {
		const storage: PrefsStorage = {
			getItem: () => {
				throw new Error('SecurityError');
			},
			setItem: () => {}
		};
		expect(loadPrefs(storage)).toEqual({ filters: defaultFilters(), panelOpen: false });
	});

	it('swallows a setItem that throws', () => {
		const storage: PrefsStorage = {
			getItem: () => null,
			setItem: () => {
				throw new Error('QuotaExceededError');
			}
		};
		expect(() => savePrefs({ filters: defaultFilters(), panelOpen: true }, storage)).not.toThrow();
	});

	it('ignores unknown link kinds and keeps defaults for missing ones', () => {
		const storage = memoryStorage({
			[PREFS_KEY]: JSON.stringify({
				filters: { links: { tag: false, wormhole: true, similar: 'yes' }, colourBy: 'mood' },
				panelOpen: 'sure'
			})
		});
		const { filters, panelOpen } = loadPrefs(storage);
		const expected = defaultFilters();
		expected.links.tag = false;
		expect(filters).toEqual(expected);
		expect(Object.keys(filters.links)).not.toContain('wormhole');
		expect(panelOpen).toBe(false);
	});

	it('works without any storage at all', () => {
		expect(loadPrefs(null)).toEqual({ filters: defaultFilters(), panelOpen: false });
		expect(() => savePrefs({ filters: defaultFilters(), panelOpen: false }, null)).not.toThrow();
	});
});
