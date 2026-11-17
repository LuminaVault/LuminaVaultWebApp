import { decodeHvJson, payloadText } from '#lib/api/json-keys.js';
import type { components } from '#lib/types/generated/api.js';
import type { HermesGatewayApplyJobStatus, HermesGatewayApplyStep } from './types';

type HermesGatewayApplyJobState = components['schemas']['HermesGatewayApplyJobState'];

export type ParsedApplyEvent =
	| { kind: 'step'; step: HermesGatewayApplyStep }
	| { kind: 'status'; state: HermesGatewayApplyJobState }
	| { kind: 'done'; snapshot: HermesGatewayApplyJobStatus }
	| { kind: 'error'; message: string }
	| { kind: 'unknown' };

export function parseHermesApplyEvent(data: Uint8Array): ParsedApplyEvent {
	const raw = decodeHvJson<{ type?: string; payload?: unknown }>(new TextDecoder().decode(data));
	switch (raw.type) {
		case 'step':
			return { kind: 'step', step: raw.payload as HermesGatewayApplyStep };
		case 'status':
			return { kind: 'status', state: raw.payload as HermesGatewayApplyJobState };
		case 'done':
			return { kind: 'done', snapshot: raw.payload as HermesGatewayApplyJobStatus };
		case 'error':
			return { kind: 'error', message: payloadText(raw.payload, 'Apply failed.') };
		default:
			return { kind: 'unknown' };
	}
}
