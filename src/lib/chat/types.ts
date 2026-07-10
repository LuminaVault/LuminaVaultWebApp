import type { components } from '$lib/types/generated/api';

export type QueryStreamEvent = components['schemas']['QueryStreamEvent'];
export type QueryHitDTO = components['schemas']['QueryHitDTO'];
export type ProviderFallbackNoticeDTO = components['schemas']['ProviderFallbackNoticeDTO'];
export type ConversationDTO = components['schemas']['ConversationDTO'];
export type ConversationMessageDTO = components['schemas']['ConversationMessageDTO'];
export type ChatInboxItemDTO = components['schemas']['ChatInboxItemDTO'];
export type RouterRoutingEventDTO = components['schemas']['RouterRoutingEventDTO'];
export type RouterUsageDTO = components['schemas']['RouterUsageDTO'];
export type ParallelStreamEventDTO = components['schemas']['ParallelStreamEventDTO'];
export type ParallelStrategyDTO = components['schemas']['ParallelStrategyDTO'];
export type ParallelExecutionStatusDTO = components['schemas']['ParallelExecutionStatusDTO'];

export type ChatMessageRole = 'user' | 'assistant' | 'system';

export interface ChatMessage {
	id: string;
	role: ChatMessageRole;
	content: string;
	sources?: QueryHitDTO[];
	followUps?: string[];
	parallelExecutionID?: string;
}

export interface LiveParallelOutput {
	id: string;
	participantID?: string;
	role: string;
	provider?: string;
	model?: string;
	stage: string;
	round: number;
	content: string;
	status: ParallelExecutionStatusDTO;
}

export type ChatPhase = 'idle' | 'starting' | 'streaming' | { failed: string };

export function isStreamingPhase(phase: ChatPhase): boolean {
	return phase === 'starting' || phase === 'streaming';
}
