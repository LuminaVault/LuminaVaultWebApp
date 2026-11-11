import { cssVar } from '#lib/theme/css-var.js';
import { LINK_KINDS, type LinkKind } from './brain-api';

/**
 * The brain graph's colours, read from `palette.css`. A canvas cannot resolve
 * `var(--x)`, so the renderers take this snapshot and are handed a fresh one
 * when the mode or the accent variant changes.
 */
export type GraphTheme = {
	background: string;
	label: string;
	dim: string;
	hub: string;
	/** Ring around selected points. */
	highlight: string;
	/** Font stack for labels. */
	font: string;
	link: Record<LinkKind, string>;
	categories: string[];
};

export const CATEGORY_COUNT = 8;

// Only reached during SSR, where nothing paints; in the browser every token is set.
const UNSET = 'gray';

export function readGraphTheme(): GraphTheme {
	const link = {} as Record<LinkKind, string>;
	for (const kind of LINK_KINDS) link[kind] = cssVar(`--lv-graph-link-${kind}`, UNSET);
	const categories: string[] = [];
	for (let i = 1; i <= CATEGORY_COUNT; i++) categories.push(cssVar(`--lv-graph-cat-${i}`, UNSET));
	return {
		background: cssVar('--lv-background-base', UNSET),
		label: cssVar('--lv-graph-label', UNSET),
		dim: cssVar('--lv-graph-dim', UNSET),
		hub: cssVar('--lv-graph-node-hub', UNSET),
		highlight: cssVar('--lv-graph-highlight', UNSET),
		font: cssVar('--lv-font-body', 'sans-serif'),
		link,
		categories
	};
}

/**
 * The swatch for a colour key. Keys take swatches in `order` (the caller's
 * stable list, for example vaults as the server lists them) and wrap after
 * eight. A key outside `order` gets a swatch from a hash of its text, so it is
 * still the same every time.
 */
export function categoryColour(theme: GraphTheme, key: string, order: string[]): string {
	const swatches = theme.categories;
	if (swatches.length === 0) return theme.dim;
	const at = order.indexOf(key);
	const slot = at >= 0 ? at : hash(key);
	return swatches[slot % swatches.length];
}

function hash(text: string): number {
	let h = 0;
	for (let i = 0; i < text.length; i++) h = (Math.imul(h, 31) + text.charCodeAt(i)) >>> 0;
	return h;
}
