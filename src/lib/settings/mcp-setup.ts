export type AgentClientKind = 'claude_code' | 'codex' | 'hermes' | 'other';

/** `read` keys can only call MCP tools that change nothing. */
export type AgentConnectionAccess = 'read' | 'read_write';

export const AGENT_CLIENT_KINDS: { id: AgentClientKind; label: string }[] = [
	{ id: 'claude_code', label: 'Claude Code' },
	{ id: 'codex', label: 'Codex' },
	{ id: 'hermes', label: 'Hermes' },
	{ id: 'other', label: 'Other MCP client' }
];

export function agentClientLabel(kind: AgentClientKind): string {
	return AGENT_CLIENT_KINDS.find((option) => option.id === kind)?.label ?? kind;
}

export interface AgentConnectionDTO {
	id: string;
	name: string;
	clientKind: AgentClientKind;
	tokenPrefix: string;
	createdAt: string;
	lastUsedAt: string | null;
	/** May reach Health, Calendar and Reminders over MCP. Absent on older servers. */
	allowPersonalData?: boolean;
	/** Absent on older servers, where every key could write. */
	access?: AgentConnectionAccess;
}

/** Whether a key may call the MCP tools that change something. */
export function canWrite(connection: AgentConnectionDTO): boolean {
	return (connection.access ?? 'read_write') === 'read_write';
}

export interface AgentConnectionSetupDTO {
	kind: AgentClientKind;
	url: string;
	token: string;
	configLabel: string;
	configLang: string;
	config: string;
	safeLabel?: string | null;
	safeLang?: string | null;
	safe?: string | null;
	export?: string | null;
	safeNote?: string | null;
	prompt: string;
}

export interface AgentConnectionIssuedResponse {
	connection: AgentConnectionDTO;
	token: string;
	setup: AgentConnectionSetupDTO;
}

export interface AgentConnectionsListResponse {
	connections: AgentConnectionDTO[];
}

export const PLACEHOLDER_TOKEN = 'PASTE_YOUR_KEY_HERE__create_one_below';
