import type { components } from '#lib/types/generated/api-go.js';

export type BrainGraph = components['schemas']['BrainGraphResponse'];
export type BrainNode = components['schemas']['BrainGraphNode'];
export type BrainEdge = components['schemas']['BrainGraphEdge'];
export type BrainVault = components['schemas']['BrainGraphVault'];

export type LinkKind = 'link' | 'source' | 'tag' | 'author' | 'entity' | 'space' | 'similar';
export type NodeKind = 'note' | 'memory' | 'tag' | 'author' | 'entity' | 'space';

export const LINK_KINDS: LinkKind[] = [
	'link',
	'source',
	'tag',
	'author',
	'entity',
	'space',
	'similar'
];
export const HUB_KINDS: NodeKind[] = ['tag', 'author', 'entity', 'space'];
export const LINK_LABELS: Record<LinkKind, string> = {
	link: 'Links',
	source: 'Sources',
	tag: 'Tags',
	author: 'Authors',
	entity: 'Mentions',
	space: 'Spaces',
	similar: 'Similar'
};

/** `vaults: null` (or an empty list) means every vault the user can see. */
export type GraphRequest = {
	vaults: string[] | null;
	focus: string | null;
	depth: number;
	similar: boolean;
};

const UNFOCUSED_LIMIT = 800;

/**
 * Builds the `/v1/brain/graph` URL. `similar` is requested only when asked for.
 * A focused request omits `author`: a single author hub would pull in the whole
 * graph. Focused on an author hub itself it keeps `author`, or the graph asked
 * for could not contain the focus and the server would answer 404. An
 * unfocused request is capped by `limit`; a focused one is bounded by `depth`
 * instead.
 */
export function graphQuery(req: GraphRequest): string {
	const focused = req.focus !== null && req.focus !== '';
	const dropAuthor = focused && !(req.focus as string).startsWith('author:');
	const links = LINK_KINDS.filter((kind) => {
		if (kind === 'similar') return req.similar;
		return !(dropAuthor && kind === 'author');
	});
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Local query builder, stringified into the URL below and then dropped.
	const params = new URLSearchParams({ links: links.join(',') });
	if (focused) {
		params.set('focus', req.focus as string);
		params.set('depth', String(clampDepth(req.depth)));
	} else {
		params.set('limit', String(UNFOCUSED_LIMIT));
	}
	if (req.vaults && req.vaults.length > 0) params.set('vaults', req.vaults.join(','));
	return `/v1/brain/graph?${params}`;
}

function clampDepth(depth: number): number {
	if (!Number.isFinite(depth)) return 1;
	return Math.min(3, Math.max(1, Math.trunc(depth)));
}
