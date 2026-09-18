import { decodeHvJson } from '$lib/api/json-keys';
import type { components } from '$lib/types/generated/api';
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
	| { kind: 'error'; message: string }
	| { kind: 'linkSaved' }
	/** This turn escalated to a Hermes agent run. `done` follows immediately
	 *  and does NOT mean the turn finished — the answer and the tool trail
	 *  arrive on the run's own event feed. */
	| { kind: 'hermesRun'; ref: ChatHermesRunRef }
	| { kind: 'unknown' };

export type ChatHermesRunRef = components['schemas']['ChatHermesRunRefDTO'];

export function parseStreamEvent(data: Uint8Array): ParsedStreamEvent {
	const event = decodeHvJson<QueryStreamEvent>(new TextDecoder().decode(data));

	switch (event.type) {
		case 'source':
			return { kind: 'source', hit: event.payload as QueryHitDTO };
		case 'token':
			return { kind: 'token', delta: String(event.payload ?? '') };
		case 'summary':
			return { kind: 'summary', text: String(event.payload ?? '') };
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
			return { kind: 'error', message: String(event.payload ?? 'Stream failed.') };
		case 'link_saved':
			return { kind: 'linkSaved' };
		case 'hermes_run':
			return { kind: 'hermesRun', ref: event.payload as ChatHermesRunRef };
		default:
			return { kind: 'unknown' };
	}
}
