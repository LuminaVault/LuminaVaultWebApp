import type { BrainNode } from './brain-api';
import { groupMembers, isHub, type GraphIndex } from './graph-model';
import type { Highlight } from './selection.svelte';

/**
 * What the selection tray offers for a given selection. Pure, so the rules
 * (which action applies to which selection, and why one does not) are tested
 * without a page. Every action is always listed, so the tray does not jump
 * around as the selection changes; one that does not apply says why.
 */
export type TrayActionID = 'open' | 'focus' | 'group' | 'explain' | 'ask';
export type TrayAction = {
	id: TrayActionID;
	label: string;
	enabled: boolean;
	/** Why it is disabled; null when it is enabled. */
	reason: string | null;
};

const CHIP_MAX = 24;

function available(id: TrayActionID, label: string, why: string | null): TrayAction {
	return { id, label, enabled: why === null, reason: why };
}

/** `index` is the graph on screen; Select group needs members there to select. */
export function trayActions(nodes: BrainNode[], index: GraphIndex | null): TrayAction[] {
	const one = nodes.length === 1 ? nodes[0] : null;
	return [
		available(
			'open',
			'Open',
			!one
				? 'Select one note or memory to open it'
				: isHub(one)
					? 'A group cannot be opened; use Select group'
					: null
		),
		available('focus', 'Focus', one ? null : 'Select exactly one to focus on it'),
		available(
			'group',
			'Select group',
			!one || !isHub(one)
				? 'Select one tag, author, mention or Space to select its group'
				: !index || groupMembers(index, one.id).length === 0
					? 'No notes in this group are showing'
					: null
		),
		available(
			'explain',
			'Explain connection',
			nodes.length === 2 ? null : 'Select exactly two to explain a connection'
		),
		available('ask', 'Ask', nodes.length > 0 ? null : 'Select something to ask about it')
	];
}

/** What running an action may touch. Only `focus` leads to a graph request. */
export type TrayContext = {
	index: GraphIndex;
	activeVaultID: string | null;
	/** Replaces the selection. */
	select(ids: string[]): void;
	focus(id: string): void;
	open(node: BrainNode): void;
	explain(fromNodeID: string, toNodeID: string): void;
	/** Opens the reasoning panel with `query`; `send` asks it at once. */
	ask(query: string, send: boolean): void;
};

/** Runs `id` for `nodes`. Returns false, doing nothing, when it does not apply. */
export function runTrayAction(id: TrayActionID, nodes: BrainNode[], ctx: TrayContext): boolean {
	const action = trayActions(nodes, ctx.index).find((a) => a.id === id);
	if (!action?.enabled) return false;
	switch (id) {
		case 'open':
			ctx.open(nodes[0]);
			break;
		case 'focus':
			ctx.focus(nodes[0].id);
			break;
		case 'group':
			ctx.select(groupMembers(ctx.index, nodes[0].id));
			break;
		case 'explain': {
			const [a, b] = nodes;
			const target = explainTarget(a, b, ctx.activeVaultID);
			if (target) ctx.explain(target.from, target.to);
			else ctx.ask(explainQuery(a.label, b.label), true);
			break;
		}
		case 'ask':
			ctx.ask(askQuery(nodes.map((n) => n.label)), false);
			break;
	}
	return true;
}

/**
 * The knowledge-node ids to explain between, when both points are entity hubs
 * known in the active vault (the reasoning routes are scoped to it). Vault ids
 * are compared case-insensitively: graph ids are uppercase, the session's may
 * not be.
 */
export function explainTarget(
	a: BrainNode,
	b: BrainNode,
	activeVaultID: string | null
): { from: string; to: string } | null {
	if (!activeVaultID) return null;
	const from = refIn(a, activeVaultID);
	const to = refIn(b, activeVaultID);
	return from && to ? { from, to } : null;
}

function refIn(node: BrainNode, vaultID: string): string | null {
	if (node.kind !== 'entity') return null;
	const wanted = vaultID.toLowerCase();
	return node.refs?.find((r) => r.vaultID.toLowerCase() === wanted)?.id ?? null;
}

/** Names at most this many points in a prefilled question. */
const ASK_NAMES = 5;

export function askQuery(labels: string[]): string {
	const named = labels.slice(0, ASK_NAMES).join(', ');
	const rest = labels.length - ASK_NAMES;
	return `What connects ${named}${rest > 0 ? ` and ${rest} more` : ''}?`;
}

export function explainQuery(a: string, b: string): string {
	return `How are "${a}" and "${b}" connected?`;
}

/** At most 24 characters, the last an ellipsis when it was cut. */
export function chipLabel(label: string): string {
	return label.length <= CHIP_MAX ? label : `${label.slice(0, CHIP_MAX - 1).trimEnd()}…`;
}

/**
 * Adds the memories a reasoning answer names to the lit set: only the ones on
 * screen, uppercased to match graph ids, and not their neighbours. With
 * nothing selected or hovered they are the whole lit set, so the rest dims.
 */
export function withReasoning(
	h: Highlight,
	memoryIDs: Iterable<string>,
	index: GraphIndex
): Highlight {
	const named: string[] = [];
	for (const id of memoryIDs) {
		const upper = id.toUpperCase();
		if (index.byID.has(upper)) named.push(upper);
	}
	if (named.length === 0) return h;
	const lit = new Set(h.lit ?? []);
	for (const id of named) lit.add(id);
	return { ...h, lit };
}
