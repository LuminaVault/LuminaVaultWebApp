import { decodeHvJson, payloadText } from '#lib/api/json-keys.js';
import type { StructuredAPIErrorCta } from '#lib/api/structured-error.js';
import type { components } from '#lib/types/generated/api.js';
import { parseAssistantAction, type AssistantAction } from '#lib/chat/assistant-actions.svelte.js';
import type {
	ProviderFallbackNoticeDTO,
	ParallelStreamEventDTO,
	QueryHitDTO,
	QueryStreamEvent,
	RouterRoutingEventDTO,
	RouterUsageDTO
} from './types';

export type ParsedStreamEvent =
	| { kind: 'source'; hit: QueryHitDTO }
	| { kind: 'token'; delta: string }
	| { kind: 'summary'; text: string }
	| { kind: 'followUps'; suggestions: string[] }
	| { kind: 'fallback'; notice: ProviderFallbackNoticeDTO }
	| { kind: 'routing'; routing: RouterRoutingEventDTO }
	| { kind: 'usage'; usage: RouterUsageDTO }
	| { kind: 'parallel'; progress: ParallelStreamEventDTO }
	| { kind: 'done' }
	/** `code` and `cta` are present when the server knows the ways out
	 *  (LuminaVaultShared 5.20.0 `errorDetail`): the same recovery actions an
	 *  HTTP error envelope carries, so the chat can offer the same buttons. */
	| { kind: 'error'; message: string; code?: string; cta?: StructuredAPIErrorCta[] }
	| { kind: 'linkSaved' }
	/** This turn escalated to a Hermes agent run. `done` follows immediately
	 *  and does NOT mean the turn finished — the answer and the tool trail
	 *  arrive on the run's own event feed. */
	| { kind: 'hermesRun'; ref: ChatHermesRunRef }
	/** The assistant changed something in the app, or asks to. Sent only to a
	 *  client that declared `chat.app_actions`. */
	| { kind: 'assistantAction'; action: AssistantAction }
	| { kind: 'unknown' };

export type ChatHermesRunRef = components['schemas']['ChatHermesRunRefDTO'];

export function parseStreamEvent(data: Uint8Array): ParsedStreamEvent {
	const event = decodeHvJson<QueryStreamEvent>(new TextDecoder().decode(data));

	// Read as a string: the server may send a type the generated enum lacks.
	switch (event.type as string) {
		case 'source':
			return { kind: 'source', hit: event.payload as QueryHitDTO };
		case 'token':
			return { kind: 'token', delta: payloadText(event.payload) };
		case 'summary':
			return { kind: 'summary', text: payloadText(event.payload) };
		case 'follow_ups':
			return { kind: 'followUps', suggestions: (event.payload as string[]) ?? [] };
		case 'fallback':
			return { kind: 'fallback', notice: event.payload as ProviderFallbackNoticeDTO };
		case 'routing':
			return { kind: 'routing', routing: event.payload as RouterRoutingEventDTO };
		case 'usage':
			return { kind: 'usage', usage: event.payload as RouterUsageDTO };
		case 'parallel':
			return { kind: 'parallel', progress: event.payload as ParallelStreamEventDTO };
		case 'done':
			return { kind: 'done' };
		case 'error':
			return parseErrorEvent(event);
		case 'link_saved':
			return { kind: 'linkSaved' };
		case 'hermes_run':
			return { kind: 'hermesRun', ref: event.payload as ChatHermesRunRef };
		case 'assistant_action': {
			// A payload this build cannot draw is skipped, not an error.
			const action = parseAssistantAction(event.payload);
			return action ? { kind: 'assistantAction', action } : { kind: 'unknown' };
		}
		default:
			return { kind: 'unknown' };
	}
}

function isRecoveryAction(token: unknown): token is StructuredAPIErrorCta {
	return token === 'add_key' || token === 'switch_to_managed' || token === 'upgrade';
}

/** `code` and `cta` ride beside `payload`, so an error frame from an older
 *  server — or a plain one — parses exactly as before. */
function parseErrorEvent(event: QueryStreamEvent): ParsedStreamEvent {
	const message = payloadText(event.payload, 'Stream failed.');
	const detail = event as { code?: unknown; cta?: unknown };
	if (typeof detail.code !== 'string') return { kind: 'error', message };
	const cta = Array.isArray(detail.cta) ? detail.cta.filter(isRecoveryAction) : [];
	return { kind: 'error', message, code: detail.code, cta };
}
