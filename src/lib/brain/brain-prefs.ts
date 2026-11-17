import { LINK_KINDS } from './brain-api';
import type { BrainView } from './brain-url';
import { defaultFilters, type ColourBy, type GraphFilters } from './graph-model';

/**
 * The /brain filters and the 2D/3D pick a person keeps between visits. The
 * vault set is not one of them: it lives in the URL (`?vaults=`), so it is
 * never stored here and always loads as `null`. Neither is whether the filter
 * sheet was open: it is modal, and a visit should not start behind it.
 */
export const PREFS_KEY = 'lv_brain_prefs_v1';

/** `view: null` until a view has been picked. */
export type BrainPrefs = { filters: GraphFilters; view: BrainView | null };
export type PrefsStorage = Pick<Storage, 'getItem' | 'setItem'>;

const COLOUR_BY: ReadonlySet<unknown> = new Set<ColourBy>(['vault', 'space', 'author', 'kind']);

function isColourBy(value: unknown): value is ColourBy {
	return COLOUR_BY.has(value);
}

/** `localStorage`, or null where reading it throws (private mode, blocked site data, SSR). */
function browserStorage(): PrefsStorage | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}

function defaults(): BrainPrefs {
	return { filters: defaultFilters(), view: null };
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
	if (isColourBy(stored.colourBy)) prefs.filters.colourBy = stored.colourBy;
	if (raw.view === '2d' || raw.view === '3d') prefs.view = raw.view;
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
			JSON.stringify({ filters: { links, showOrphans, colourBy }, view: prefs.view })
		);
	} catch {
		// Full or blocked storage: the prefs last for this visit only.
	}
}

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
