import type { BrainEdge, BrainGraph, BrainNode, GraphRequest, LinkKind } from './brain-api';

export type ColourBy = 'vault' | 'space' | 'author' | 'kind';
export type GraphFilters = {
	links: Record<LinkKind, boolean>;
	vaults: Set<string> | null;
	showOrphans: boolean;
	colourBy: ColourBy;
};
export type GraphIndex = {
	byID: Map<string, BrainNode>;
	neighbours: Map<string, Set<string>>;
	edgesOf: Map<string, BrainEdge[]>;
};
export type VisibleGraph = { nodes: BrainNode[]; edges: BrainEdge[]; index: GraphIndex };

export function defaultFilters(): GraphFilters {
	return {
		links: {
			link: true,
			source: true,
			tag: true,
			author: true,
			entity: true,
			space: true,
			similar: false
		},
		vaults: null,
		showOrphans: true,
		colourBy: 'vault'
	};
}

export function isHub(node: BrainNode): boolean {
	return (
		node.kind === 'tag' || node.kind === 'author' || node.kind === 'entity' || node.kind === 'space'
	);
}

/**
 * Applies the filters in one pass per stage. Hub edges run from the item to the
 * hub with the hub's own kind, so a hub's members are the distinct items on the
 * `from` side of those edges. Never mutates `graph`.
 */
export function visibleGraph(graph: BrainGraph, filters: GraphFilters): VisibleGraph {
	const { links } = filters;
	// The server writes vault ids in uppercase; a hand-typed set may not be.
	const vaults = filters.vaults && new Set([...filters.vaults].map((v) => v.toUpperCase()));

	// Rules 2 and 3: node-level toggles and vault restriction.
	const alive = new Map<string, BrainNode>();
	for (const n of graph.nodes) {
		const hub = isHub(n);
		if (hub && !links[n.kind as LinkKind]) continue;
		const inVault = n.vaultID !== undefined && vaults?.has(n.vaultID.toUpperCase());
		if (vaults && (!hub || n.kind === 'space') && !inVault) continue;
		alive.set(n.id, n);
	}

	// Rules 1 and 5 (first pass): edges whose kind is on and whose endpoints survive.
	const edges: BrainEdge[] = [];
	const members = new Map<string, Set<string>>();
	for (const e of graph.edges) {
		if (!links[e.kind]) continue;
		const from = alive.get(e.from);
		const to = alive.get(e.to);
		if (!from || !to) continue;
		edges.push(e);
		if (isHub(to) && !isHub(from) && e.kind === to.kind) {
			let set = members.get(to.id);
			if (!set) members.set(to.id, (set = new Set()));
			set.add(from.id);
		}
	}

	// Rule 4: hubs need at least two members.
	for (const n of alive.values()) {
		if (isHub(n) && (members.get(n.id)?.size ?? 0) < 2) alive.delete(n.id);
	}

	// Rule 5 (again, now that hubs are gone).
	const kept = edges.filter((e) => alive.has(e.from) && alive.has(e.to));

	// Rule 6: orphans.
	if (!filters.showOrphans) {
		const linked = new Set<string>();
		for (const e of kept) {
			linked.add(e.from);
			linked.add(e.to);
		}
		for (const n of [...alive.values()]) {
			if (!isHub(n) && !linked.has(n.id)) alive.delete(n.id);
		}
	}

	// Rule 7: index.
	const index: GraphIndex = { byID: alive, neighbours: new Map(), edgesOf: new Map() };
	for (const id of alive.keys()) {
		index.neighbours.set(id, new Set());
		index.edgesOf.set(id, []);
	}
	for (const e of kept) {
		index.neighbours.get(e.from)?.add(e.to);
		index.neighbours.get(e.to)?.add(e.from);
		index.edgesOf.get(e.from)?.push(e);
		if (e.to !== e.from) index.edgesOf.get(e.to)?.push(e);
	}
	return { nodes: [...alive.values()], edges: kept, index };
}

/** The ids plus their direct neighbours. Ids the index does not know are ignored. */
export function litSet(index: GraphIndex, ids: Iterable<string>): Set<string> {
	const lit = new Set<string>();
	for (const id of ids) {
		const near = index.neighbours.get(id);
		if (!near) continue;
		lit.add(id);
		for (const other of near) lit.add(other);
	}
	return lit;
}

/** Item ids attached to a hub by an edge of the hub's own kind. */
export function groupMembers(index: GraphIndex, hubID: string): string[] {
	const hub = index.byID.get(hubID);
	if (!hub) return [];
	const out = new Set<string>();
	for (const e of index.edgesOf.get(hubID) ?? []) {
		if (e.to === hubID && e.kind === hub.kind) out.add(e.from);
	}
	return [...out];
}

/** Case-insensitive label search; prefix matches rank before substring matches. */
export function searchNodes(nodes: BrainNode[], query: string, limit = 8): BrainNode[] {
	const q = query.trim().toLowerCase();
	if (!q) return [];
	const prefix: BrainNode[] = [];
	const inside: BrainNode[] = [];
	for (const n of nodes) {
		const at = n.label.toLowerCase().indexOf(q);
		if (at === 0) prefix.push(n);
		else if (at > 0) inside.push(n);
		if (prefix.length >= limit) break;
	}
	return prefix.concat(inside).slice(0, limit);
}

export function colourKey(node: BrainNode, by: ColourBy, index: GraphIndex): string {
	switch (by) {
		case 'vault':
			return node.vaultID ?? (isHub(node) ? 'hub' : 'none');
		case 'kind':
			return node.kind;
		case 'space':
			return node.spaceID ?? 'none';
		case 'author':
			for (const e of index.edgesOf.get(node.id) ?? []) {
				if (e.kind === 'author' && e.from === node.id) return e.to;
			}
			return 'none';
	}
}

/**
 * Similar is on and was asked for, and the server found none: worth saying,
 * or the switch looks broken.
 */
export function noSimilarFound(
	graph: BrainGraph | null,
	loaded: GraphRequest | null,
	similarOn: boolean
): boolean {
	if (!graph || !loaded?.similar || !similarOn) return false;
	return !graph.edges.some((e) => e.kind === 'similar');
}

export type LegendKey = { key: string; label: string; count: number };

const LEGEND_MAX = 8;
const KIND_NAMES: Record<string, string> = {
	note: 'Note',
	memory: 'Memory',
	tag: 'Tag',
	author: 'Author',
	entity: 'Mention',
	space: 'Space'
};

/**
 * What each colour means when points are coloured by Space, author or type:
 * the commonest keys among the notes and memories on screen (hubs are drawn
 * as rings, not in a key's colour), then how many more there are. Vaults have
 * none: their chips carry the dots. `labelOf` names a hub by id from the
 * whole graph.
 */
export function colourLegend(
	visible: VisibleGraph,
	by: ColourBy,
	labelOf: (id: string) => string | null
): { keys: LegendKey[]; more: number } {
	if (by === 'vault') return { keys: [], more: 0 };
	const counts = new Map<string, number>();
	for (const n of visible.nodes) {
		if (isHub(n)) continue;
		const key = colourKey(n, by, visible.index);
		counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	const name = (key: string): string => {
		if (by === 'kind') return KIND_NAMES[key] ?? key;
		if (key === 'none') return by === 'space' ? 'No Space' : 'No author';
		return labelOf(by === 'space' ? `space:${key}` : key) ?? key;
	};
	const keys = [...counts]
		.map(([key, count]) => ({ key, label: name(key), count }))
		.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
	return { keys: keys.slice(0, LEGEND_MAX), more: Math.max(0, keys.length - LEGEND_MAX) };
}
