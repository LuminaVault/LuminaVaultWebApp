/**
 * `/v1/agents/*` — the Agents page: where the user's agents run (LuminaVault's
 * own agent and their own Hermes), sessions across every profile, and each
 * session's log. Read-only.
 *
 * One typed function per route, all going through the session's `ApiClient`.
 * See `LuminaVaultServer/Sources/App/Agents/AgentsController.swift`.
 */

import type { RequestOptions } from '#lib/api/client.js';
import type { components } from '#lib/types/generated/api.js';

export type AgentInstance = components['schemas']['AgentInstanceDTO'];
export type AgentInstancesResponse = components['schemas']['AgentInstancesResponse'];
export type AgentSession = components['schemas']['AgentSessionDTO'];
export type AgentSessionsResponse = components['schemas']['AgentSessionsResponse'];
export type AgentInstanceErrorDTO = components['schemas']['AgentInstanceErrorDTO'];
export type AgentMessage = components['schemas']['AgentMessageDTO'];
export type AgentSessionMessagesResponse = components['schemas']['AgentSessionMessagesResponse'];

export interface AgentsApi {
	request<T>(path: string, options?: RequestOptions): Promise<T>;
}

export interface AgentSessionFilter {
	instance?: string;
	profile?: string;
	source?: string;
	live?: boolean;
	limit?: number;
}

export const agentsPaths = {
	instances: () => '/v1/agents/instances',
	sessions: (filter: AgentSessionFilter = {}) => {
		const query = new URLSearchParams();
		if (filter.instance) query.set('instance', filter.instance);
		if (filter.profile) query.set('profile', filter.profile);
		if (filter.source) query.set('source', filter.source);
		if (filter.live) query.set('live', 'true');
		if (filter.limit) query.set('limit', String(filter.limit));
		const qs = query.toString();
		return qs ? `/v1/agents/sessions?${qs}` : '/v1/agents/sessions';
	},
	messages: (instance: string, session: string, profile?: string | null) => {
		const base = `/v1/agents/instances/${encodeURIComponent(instance)}/sessions/${encodeURIComponent(session)}/messages`;
		return profile ? `${base}?profile=${encodeURIComponent(profile)}` : base;
	}
};

export function listAgentInstances(api: AgentsApi): Promise<AgentInstancesResponse> {
	return api.request<AgentInstancesResponse>(agentsPaths.instances());
}

export function listAgentSessions(
	api: AgentsApi,
	filter: AgentSessionFilter = {}
): Promise<AgentSessionsResponse> {
	return api.request<AgentSessionsResponse>(agentsPaths.sessions(filter));
}

export function getAgentSessionMessages(
	api: AgentsApi,
	instance: string,
	session: string,
	profile?: string | null
): Promise<AgentSessionMessagesResponse> {
	return api.request<AgentSessionMessagesResponse>(
		agentsPaths.messages(instance, session, profile)
	);
}

/** Human label for where a session happened. */
export function sourceLabel(source: string): string {
	const labels: Record<string, string> = {
		app: 'LuminaVault app',
		telegram: 'Telegram',
		discord: 'Discord',
		whatsapp: 'WhatsApp',
		slack: 'Slack',
		cron: 'Scheduled job',
		api_server: 'API',
		cli: 'Terminal'
	};
	return labels[source] ?? source;
}

/**
 * The tools an assistant message called, by name, from its raw `toolCalls`
 * JSON. Unparseable input yields an empty list rather than an error: the log
 * still shows the message.
 */
export function toolCallNames(toolCalls: string | null | undefined): string[] {
	if (!toolCalls) return [];
	try {
		const parsed: unknown = JSON.parse(toolCalls);
		if (!Array.isArray(parsed)) return [];
		return parsed
			.map((call) => {
				const fn = (call as { function?: { name?: unknown } })?.function;
				return typeof fn?.name === 'string' ? fn.name : null;
			})
			.filter((name): name is string => name !== null);
	} catch {
		return [];
	}
}
