import { LINK_KINDS } from './brain-api';
import { defaultFilters, type ColourBy, type GraphFilters } from './graph-model';

/**
 * The /brain filters a person keeps between visits. The vault set is not one
 * of them: it lives in the URL (`?vaults=`), so it is never stored here and
 * always loads as `null`.
 */
export const PREFS_KEY = 'lv_brain_prefs_v1';

export type BrainPrefs = { filters: GraphFilters; panelOpen: boolean };
export type PrefsStorage = Pick<Storage, 'getItem' | 'setItem'>;

const COLOUR_BY: ColourBy[] = ['vault', 'space', 'author', 'kind'];

/** `localStorage`, or null where reading it throws (private mode, blocked site data, SSR). */
function browserStorage(): PrefsStorage | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}

function defaults(): BrainPrefs {
	return { filters: defaultFilters(), panelOpen: false };
}

/** Stored prefs over the defaults; anything missing, unknown or the wrong type is ignored. */
export function loadPrefs(storage: PrefsStorage | null = browserStorage()): BrainPrefs {
	const prefs = defaults();
	let raw: unknown;
	try {
		const text = storage?.getItem(PREFS_KEY);
		if (!text) return prefs;
		raw = JSON.parse(text);
	} catch {
		return prefs;
	}
	if (!isObject(raw)) return prefs;

	const stored = isObject(raw.filters) ? raw.filters : {};
	const links = isObject(stored.links) ? stored.links : {};
	for (const kind of LINK_KINDS) {
		const value = links[kind];
		if (typeof value === 'boolean') prefs.filters.links[kind] = value;
	}
	if (typeof stored.showOrphans === 'boolean') prefs.filters.showOrphans = stored.showOrphans;
	if (COLOUR_BY.includes(stored.colourBy as ColourBy)) {
		prefs.filters.colourBy = stored.colourBy as ColourBy;
	}
	if (typeof raw.panelOpen === 'boolean') prefs.panelOpen = raw.panelOpen;
	return prefs;
}

export function savePrefs(
	prefs: BrainPrefs,
	storage: PrefsStorage | null = browserStorage()
): void {
	const { links, showOrphans, colourBy } = prefs.filters;
	try {
		storage?.setItem(
			PREFS_KEY,
			JSON.stringify({ filters: { links, showOrphans, colourBy }, panelOpen: prefs.panelOpen })
		);
	} catch {
		// Full or blocked storage: the prefs last for this visit only.
	}
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
