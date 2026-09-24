/**
 * `/v1/agents/rooms/*` — threads where the user and several of their agents
 * talk. See `LuminaVaultServer/Sources/App/Agents/AgentRoomsController.swift`.
 *
 * Posting streams the chain it starts: the user's message, then `thinking`
 * and `message` frames per agent turn, then `done`.
 */

import type { RequestOptions, StreamRequestOptions } from '#lib/api/client.js';
import type { components } from '#lib/types/generated/api.js';

export type AgentRoom = components['schemas']['AgentRoomDTO'];
export type AgentRoomMember = components['schemas']['AgentRoomMemberDTO'];
export type AgentRoomMessage = components['schemas']['AgentRoomMessageDTO'];
export type AgentRoomsResponse = components['schemas']['AgentRoomsResponse'];
export type AgentRoomDetailResponse = components['schemas']['AgentRoomDetailResponse'];
export type AgentRoomCandidate = components['schemas']['AgentRoomCandidateDTO'];
export type AgentRoomCandidatesResponse = components['schemas']['AgentRoomCandidatesResponse'];
export type AgentRoomCreateRequest = components['schemas']['AgentRoomCreateRequest'];
export type AgentRoomMemberRequest = components['schemas']['AgentRoomMemberRequest'];
export type AgentRoomRespondMode = components['schemas']['AgentRoomRespondMode'];
export type AgentRoomStreamEvent = components['schemas']['AgentRoomStreamEvent'];

export interface AgentRoomsApi {
	request<T>(path: string, options?: RequestOptions): Promise<T>;
	requestStream(path: string, options?: StreamRequestOptions): Promise<void>;
}

export const agentRoomsPaths = {
	candidates: () => '/v1/agents/room-candidates',
	rooms: () => '/v1/agents/rooms',
	room: (id: string) => `/v1/agents/rooms/${encodeURIComponent(id)}`,
	messages: (id: string) => `/v1/agents/rooms/${encodeURIComponent(id)}/messages`,
	stop: (id: string) => `/v1/agents/rooms/${encodeURIComponent(id)}/stop`
};

export function listRoomCandidates(api: AgentRoomsApi): Promise<AgentRoomCandidatesResponse> {
	return api.request<AgentRoomCandidatesResponse>(agentRoomsPaths.candidates());
}

export function listRooms(api: AgentRoomsApi): Promise<AgentRoomsResponse> {
	return api.request<AgentRoomsResponse>(agentRoomsPaths.rooms());
}

export function createRoom(
	api: AgentRoomsApi,
	body: AgentRoomCreateRequest
): Promise<AgentRoomDetailResponse> {
	return api.request<AgentRoomDetailResponse>(agentRoomsPaths.rooms(), {
		method: 'POST',
		bodyEncoding: 'json',
		body
	});
}

export function getRoom(api: AgentRoomsApi, id: string): Promise<AgentRoomDetailResponse> {
	return api.request<AgentRoomDetailResponse>(agentRoomsPaths.room(id));
}

export function deleteRoom(api: AgentRoomsApi, id: string): Promise<void> {
	return api.request<void>(agentRoomsPaths.room(id), { method: 'DELETE' });
}

export function stopRoom(api: AgentRoomsApi, id: string): Promise<void> {
	return api.request<void>(agentRoomsPaths.stop(id), { method: 'POST' });
}

/**
 * Posts as the user and calls `onEvent` for each frame of the chain it
 * starts. Resolves when the server closes the stream. Aborting `signal`
 * leaves the room; the server ends the chain before the next agent turn.
 */
export function postRoomMessage(
	api: AgentRoomsApi,
	id: string,
	body: string,
	onEvent: (event: AgentRoomStreamEvent) => void,
	signal?: AbortSignal
): Promise<void> {
	const decoder = new TextDecoder();
	return api.requestStream(agentRoomsPaths.messages(id), {
		method: 'POST',
		bodyEncoding: 'json',
		body: { body },
		signal,
		// An agent turn can use tools for minutes; keepalives hold the stream.
		timeoutMs: 240_000,
		onEvent: (data) => {
			const event = parseRoomEvent(decoder.decode(data));
			if (event) onEvent(event);
		}
	});
}

/** One SSE payload as a stream event, or `null` if it is not one. */
export function parseRoomEvent(payload: string): AgentRoomStreamEvent | null {
	try {
		const parsed: unknown = JSON.parse(payload);
		if (
			parsed &&
			typeof parsed === 'object' &&
			['message', 'thinking', 'done'].includes((parsed as { kind?: unknown }).kind as string)
		) {
			return parsed as AgentRoomStreamEvent;
		}
	} catch {
		// Keepalives and malformed frames are skipped, not fatal.
	}
	return null;
}

/** Adds or replaces a message by id, keeping order. */
export function mergeMessage(
	messages: AgentRoomMessage[],
	message: AgentRoomMessage
): AgentRoomMessage[] {
	const index = messages.findIndex((m) => m.id === message.id);
	if (index === -1) return [...messages, message];
	const next = [...messages];
	next[index] = message;
	return next;
}

/** Why a chain ended, in words the room shows. */
export function chainEndCopy(reason: AgentRoomStreamEvent['reason']): string | null {
	switch (reason) {
		case 'turn_cap':
			return 'Paused after 6 agent replies. Mention an agent to carry on.';
		case 'budget':
			return "This room's token budget is spent.";
		case 'stopped':
			return 'Stopped.';
		default:
			return null;
	}
}
