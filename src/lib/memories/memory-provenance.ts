/**
 * Plain-language labels for what a memory is and where it came from.
 *
 * The server records provenance as enums and free-form provider/model
 * strings. People need "Saved by Claude Code (work laptop)", not
 * `actor=model provider=mcp:claude_code`. Kept out of the page so the wording
 * is testable and the same everywhere it appears.
 */
import type { components } from '#lib/types/generated/api.js';

export type MemoryKind = components['schemas']['MemoryKind'];
export type MemoryContribution = components['schemas']['MemoryContributionDTO'];

export const MEMORY_KINDS: { id: MemoryKind; label: string; plural: string }[] = [
	{ id: 'preference', label: 'Preference', plural: 'Preferences' },
	{ id: 'decision', label: 'Decision', plural: 'Decisions' },
	{ id: 'fact', label: 'Fact', plural: 'Facts' },
	{ id: 'note', label: 'Note', plural: 'Notes' }
];

/** Label for a kind, or null for unclassified and for kinds this build does not know. */
export function kindLabel(kind: string | null | undefined): string | null {
	return MEMORY_KINDS.find((option) => option.id === kind)?.label ?? null;
}

const AGENT_CLIENTS: Record<string, string> = {
	claude_code: 'Claude Code',
	codex: 'Codex',
	hermes: 'Hermes',
	other: 'an MCP client'
};

/**
 * An agent key's save carries provider `mcp:<client kind>` and the key's name
 * as the model (`MCPCaller` on the server). A session-JWT caller is `mcp` /
 * `session`.
 */
function agentLabel(contribution: MemoryContribution): string | null {
	const provider = contribution.model?.provider;
	if (provider !== 'mcp' && !provider?.startsWith('mcp:')) return null;
	const client = AGENT_CLIENTS[provider.slice('mcp:'.length)] ?? 'an agent';
	const keyName = contribution.model?.model;
	return keyName && keyName !== 'session' ? `${client} (${keyName})` : client;
}

/** One line saying who made this change, and through what. */
export function describeContribution(contribution: MemoryContribution): string {
	const verb = contribution.operation === 'create' ? 'Saved' : 'Edited';
	const agent = agentLabel(contribution);
	if (agent) return `${verb} by ${agent}`;

	if (contribution.actor === 'user') {
		switch (contribution.source) {
			case 'vault':
				return `${verb} by you in a note`;
			case 'link':
				return `${verb} by you from a link`;
			case 'import':
				return `${verb} by you in an import`;
			case 'chat':
				return `${verb} by you from a chat`;
			default:
				return `${verb} by you`;
		}
	}

	switch (contribution.source) {
		case 'knowledge_compile':
			return `${verb} by Lumina from your notes`;
		case 'chat':
			return `${verb} from a chat answer`;
		case 'query':
			return `${verb} from a search answer`;
		case 'skill':
			return `${verb} by a skill`;
		case 'vault':
			return `${verb} from a vault note`;
		case 'import':
			return `${verb} during an import`;
		case 'link':
			return `${verb} from a saved link`;
		default:
			return `${verb} before sources were tracked`;
	}
}
