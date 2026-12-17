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

/** An app that connects by signing in: it needs only the address, no key. */
export interface SignInPreset {
	id: 'chatgpt' | 'gemini' | 'claude';
	label: string;
	steps: string[];
}

/**
 * Menu names are the apps' own and change often, so each step also says what
 * to look for.
 */
export const SIGN_IN_PRESETS: SignInPreset[] = [
	{
		id: 'chatgpt',
		label: 'ChatGPT',
		steps: [
			'On chatgpt.com, open Plugins, then Add, then Create MCP App. If you do not see it, open Settings, Connectors, Advanced settings, and turn on Developer mode.',
			'Paste the address below as the server URL and choose OAuth.',
			'Sign in to LuminaVault and choose what it may do.'
		]
	},
	{
		id: 'gemini',
		label: 'Gemini',
		steps: [
			'On gemini.google.com, open Settings, then Connected Apps. Under Custom apps, add one. This works only on the web, with Keep Activity on.',
			'Paste the address below as the MCP server URL.',
			'Sign in to LuminaVault and choose what it may do. In a chat, type @ to use it.'
		]
	},
	{
		id: 'claude',
		label: 'Claude',
		steps: [
			'In Claude, open Settings, then Connectors, then Add custom connector.',
			'Paste the address below as the remote MCP server URL and leave the advanced settings empty.',
			'Choose Connect, sign in to LuminaVault and choose what it may do.'
		]
	}
];

/**
 * What to send Muse. It has no form for a connector: it builds one when asked,
 * and keeps a key safe only when the key goes into its own credential prompt.
 * So the message says where the key goes and never holds one.
 */
export function museMessage(url: string): string {
	return [
		`Create a custom connector named LuminaVault. It is a remote MCP server using streamable HTTP at ${url}.`,
		'It needs the header "Authorization: Bearer <key>".',
		'Ask me for the key through your secure credential prompt, not in this chat.',
		'Then list its tools to check that it works.'
	].join(' ');
}

/**
 * The vault's MCP address on an API origin, for pages that have no server
 * preview to read it from (the public /connect page). Signed-in screens use
 * the `url` the server returns in its setup preview instead.
 */
export function mcpUrl(apiBaseUrl: string): string {
	return `${apiBaseUrl.trim().replace(/\/+$/, '')}/v1/mcp`;
}

export const PLACEHOLDER_TOKEN = 'PASTE_YOUR_KEY_HERE__create_one_below';
