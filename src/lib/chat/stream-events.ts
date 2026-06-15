import { decodeHvJson } from '$lib/api/json-keys';
import type {
	ProviderFallbackNoticeDTO,
	QueryHitDTO,
	QueryStreamEvent
} from './types';

export type ParsedStreamEvent =
	| { kind: 'source'; hit: QueryHitDTO }
	| { kind: 'token'; delta: string }
	| { kind: 'summary'; text: string }
	| { kind: 'followUps'; suggestions: string[] }
	| { kind: 'fallback'; notice: ProviderFallbackNoticeDTO }
	| { kind: 'done' }
	| { kind: 'error'; message: string }
	| { kind: 'linkSaved' }
	| { kind: 'unknown' };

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
		case 'done':
			return { kind: 'done' };
		case 'error':
			return { kind: 'error', message: String(event.payload ?? 'Stream failed.') };
		case 'link_saved':
			return { kind: 'linkSaved' };
		default:
			return { kind: 'unknown' };
	}
}
