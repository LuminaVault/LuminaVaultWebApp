import type { BrainEdge, BrainGraph, BrainNode, LinkKind } from './brain-api';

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
	const { links, vaults } = filters;

	// Rules 2 and 3: node-level toggles and vault restriction.
	const alive = new Map<string, BrainNode>();
	for (const n of graph.nodes) {
		const hub = isHub(n);
		if (hub && !links[n.kind as LinkKind]) continue;
		if (vaults && (!hub || n.kind === 'space') && !(n.vaultID && vaults.has(n.vaultID))) continue;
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
