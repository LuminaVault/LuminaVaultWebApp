/**
 * The /brain URL state: `?view=2d|3d`, `?focus=<id>`, `?depth=1..3` and
 * `?vaults=<csv>`. Every other filter lives in `brain-prefs`. Defaults are
 * written as an absent parameter, so the plain `/brain` is the full graph of
 * every vault, in the view last picked (`brain-prefs` keeps it; 2D before
 * any pick).
 */
export type BrainView = '2d' | '3d';
export type BrainURLState = {
	view: BrainView;
	focus: string | null;
	depth: number;
	/** `null` means every vault. */
	vaults: string[] | null;
};

export const MIN_DEPTH = 1;
export const MAX_DEPTH = 3;

export function clampDepth(depth: number): number {
	if (!Number.isFinite(depth)) return MIN_DEPTH;
	return Math.min(MAX_DEPTH, Math.max(MIN_DEPTH, Math.trunc(depth)));
}

/** Anything with `get`, so SvelteKit's read-only `page.url.searchParams` fits. */
type ReadParams = { get(name: string): string | null; toString(): string };

/**
 * `storedView` stands in for a URL that names no view; an explicit `?view=`
 * wins. Vault ids are uppercased, the way the server writes them, so a
 * hand-typed `?vaults=` matches the graph's.
 */
export function readBrainURL(params: ReadParams, storedView: BrainView = '2d'): BrainURLState {
	const focus = params.get('focus')?.trim() || null;
	const depthParam = params.get('depth');
	const viewParam = params.get('view');
	const vaults = (params.get('vaults') ?? '')
		.split(',')
		.map((v) => v.trim().toUpperCase())
		.filter((v, i, all) => v !== '' && all.indexOf(v) === i);
	return {
		view: viewParam === '3d' || viewParam === '2d' ? viewParam : storedView,
		focus,
		depth: depthParam === null ? MIN_DEPTH : clampDepth(Number(depthParam)),
		vaults: vaults.length > 0 ? vaults : null
	};
}

/**
 * The query string (without its `?`; empty for the defaults) for `current`
 * with `change` applied. Parameters this module does not own are kept as they are. Clearing
 * the focus clears the depth with it. The view is written only when it is
 * the change: 3D as `view=3d`, 2D as no parameter (the caller stores the pick).
 */
export function brainSearch(current: ReadParams, change: Partial<BrainURLState>): string {
	const next = { ...readBrainURL(current), ...change };
	if (next.focus === null) next.depth = MIN_DEPTH;
	const params = new URLSearchParams(current.toString());
	if ('view' in change) setOrDelete(params, 'view', next.view === '3d' ? '3d' : null);
	setOrDelete(params, 'focus', next.focus);
	setOrDelete(params, 'depth', next.focus && next.depth !== MIN_DEPTH ? String(next.depth) : null);
	setOrDelete(
		params,
		'vaults',
		next.vaults && next.vaults.length > 0 ? next.vaults.join(',') : null
	);
	return params.toString();
}

function setOrDelete(params: URLSearchParams, key: string, value: string | null): void {
	if (value === null) params.delete(key);
	else params.set(key, value);
}
