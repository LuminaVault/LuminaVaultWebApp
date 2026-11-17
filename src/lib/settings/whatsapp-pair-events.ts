import { decodeHvJson, payloadText } from '#lib/api/json-keys.js';
import type { components } from '#lib/types/generated/api.js';

export type HermesWhatsAppPairStatus = components['schemas']['HermesWhatsAppPairStatus'];

export type ParsedWhatsAppPairEvent =
	| { kind: 'qr'; art: string }
	| { kind: 'status'; status: HermesWhatsAppPairStatus }
	| { kind: 'linked' }
	| { kind: 'error'; message: string }
	| { kind: 'unknown' };

export function parseWhatsAppPairEvent(data: Uint8Array): ParsedWhatsAppPairEvent {
	const raw = decodeHvJson<{ type?: string; payload?: unknown }>(new TextDecoder().decode(data));
	switch (raw.type) {
		case 'qr':
			return { kind: 'qr', art: payloadText(raw.payload) };
		case 'status':
			return { kind: 'status', status: raw.payload as HermesWhatsAppPairStatus };
		case 'linked':
			return { kind: 'linked' };
		case 'error':
			return { kind: 'error', message: payloadText(raw.payload, 'Pairing failed.') };
		default:
			return { kind: 'unknown' };
	}
}
