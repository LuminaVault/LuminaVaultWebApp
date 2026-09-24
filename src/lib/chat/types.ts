import type { components } from '#lib/types/generated/api.js';
import type { MessageOrigin } from '#lib/chat/proactive.js';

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
	/** `proactive` when Hermie posted it unasked; absent means an ordinary reply. */
	origin?: MessageOrigin;
	/** Who posted a proactive message — a skill or `job-<slug>`, not a title. */
	sourceLabel?: string | null;
	createdAt?: string;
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

/** `delegated` means the turn escalated to a Hermes agent run: the chat
 *  stream is closed and the answer is arriving on the run's own feed. It is
 *  still a busy state, so the composer stays disabled and the stop control
 *  stays live. */
export type ChatPhase = 'idle' | 'starting' | 'streaming' | 'delegated' | { failed: string };

export function isStreamingPhase(phase: ChatPhase): boolean {
	return phase === 'starting' || phase === 'streaming' || phase === 'delegated';
}
