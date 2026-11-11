/**
 * A deterministic, large `GET /v1/brain/graph` body for the @perf specs:
 * 1,000 notes and memories across 3 vaults, 60 hubs, about 2,500 edges.
 *
 * Seeded (mulberry32), no `Math.random`, so two runs measure the same graph.
 * Ids use the server's real shapes: UPPERCASE uuids, `tag:<text>`,
 * `author:user:<UUID>`, `entity:<key>`, `space:<UUID>`.
 */

import { PERSONAL_VAULT_ID } from './payloads';

const SEED = 0x1a2b3c4d;
const ITEMS = 1_000;
const NOW = '2026-01-15T09:30:00Z';

export const PERF_VAULTS = [
	{ id: PERSONAL_VAULT_ID, name: 'Personal', personal: true },
	{ id: '22222222-2222-4222-8222-222222222223', name: 'Acme', personal: false },
	{ id: '22222222-2222-4222-8222-222222222224', name: 'Studio', personal: false }
];

type Kind = 'note' | 'memory' | 'tag' | 'author' | 'entity' | 'space';
type EdgeKind = 'link' | 'source' | 'tag' | 'author' | 'entity' | 'space' | 'similar';

interface PerfNode {
	id: string;
	kind: Kind;
	label: string;
	vaultID?: string;
	spaceID?: string;
	weight: number;
	createdAt?: string;
	pos?: { x: number; y: number; z: number };
}
interface PerfEdge {
	from: string;
	to: string;
	kind: EdgeKind;
}

function mulberry32(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export function brainPerfGraph() {
	const rand = mulberry32(SEED);
	const int = (n: number) => Math.floor(rand() * n);
	const hex = (n: number) =>
		Array.from({ length: n }, () => int(16).toString(16))
			.join('')
			.toUpperCase();
	const uuid = () => `${hex(8)}-${hex(4)}-4${hex(3)}-8${hex(3)}-${hex(12)}`;

	const hubs: PerfNode[] = [];
	const tags: string[] = [];
	const authors: string[] = [];
	const entities: string[] = [];
	const spaces: string[] = [];
	for (let i = 0; i < 28; i++) {
		const id = `tag:topic-${i}`;
		tags.push(id);
		hubs.push({ id, kind: 'tag', label: `topic-${i}`, weight: 0 });
	}
	for (let i = 0; i < 4; i++) {
		const id = `author:user:${uuid()}`;
		authors.push(id);
		hubs.push({ id, kind: 'author', label: `author ${i}`, weight: 0 });
	}
	for (let i = 0; i < 18; i++) {
		const id = `entity:thing-${i}`;
		entities.push(id);
		hubs.push({ id, kind: 'entity', label: `Thing ${i}`, weight: 0 });
	}
	const spaceVault: string[] = [];
	for (let i = 0; i < 10; i++) {
		const sid = uuid();
		const id = `space:${sid}`;
		const vaultID = PERF_VAULTS[i % 3].id;
		spaces.push(id);
		spaceVault.push(vaultID);
		hubs.push({ id, kind: 'space', label: `Space ${i}`, vaultID, weight: 0 });
	}

	const items: PerfNode[] = [];
	const edges: PerfEdge[] = [];
	for (let i = 0; i < ITEMS; i++) {
		const kind: Kind = i % 3 === 0 ? 'memory' : 'note';
		const si = int(spaces.length);
		const vaultID = spaceVault[si];
		const node: PerfNode = {
			id: uuid(),
			kind,
			label: `${kind === 'note' ? 'Note' : 'Memory'} ${i} about topic ${i % 28}`,
			vaultID,
			weight: 0,
			createdAt: NOW
		};
		if (rand() < 0.3) node.spaceID = spaces[si].slice('space:'.length);
		if (kind === 'memory' && i % 2 === 0) {
			node.pos = { x: rand() * 2 - 1, y: rand() * 2 - 1, z: rand() * 2 - 1 };
		}
		items.push(node);
		// Per item: one author (1,000), ~0.7 tag, ~0.25 space, ~0.25 entity.
		edges.push({ from: node.id, to: authors[int(authors.length)], kind: 'author' });
		if (rand() < 0.7) edges.push({ from: node.id, to: tags[int(tags.length)], kind: 'tag' });
		if (node.spaceID) edges.push({ from: node.id, to: `space:${node.spaceID}`, kind: 'space' });
		if (rand() < 0.25)
			edges.push({ from: node.id, to: entities[int(entities.length)], kind: 'entity' });
	}
	// Item to item links until the total reaches 2,500.
	const seen = new Set<string>();
	while (edges.length < 2_500) {
		const a = int(ITEMS);
		const b = int(ITEMS);
		if (a === b || seen.has(`${a}:${b}`)) continue;
		seen.add(`${a}:${b}`);
		edges.push({ from: items[a].id, to: items[b].id, kind: rand() < 0.8 ? 'link' : 'source' });
	}

	const nodes = [...items, ...hubs];
	const weight = new Map<string, number>();
	for (const e of edges) {
		weight.set(e.from, (weight.get(e.from) ?? 0) + 1);
		weight.set(e.to, (weight.get(e.to) ?? 0) + 1);
	}
	for (const n of nodes) n.weight = weight.get(n.id) ?? 0;

	return { generatedAt: NOW, truncated: false, vaults: PERF_VAULTS, nodes, edges };
}
