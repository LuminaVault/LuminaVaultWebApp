import type { components } from '#lib/types/generated/api.js';

export type ParallelStrategyDTO = components['schemas']['ParallelStrategyDTO'];
export type ParallelExecutionStatusDTO = components['schemas']['ParallelExecutionStatusDTO'];
export type ParallelStreamEventDTO = components['schemas']['ParallelStreamEventDTO'];
export type ParallelExecutionRequestDTO = components['schemas']['ParallelExecutionRequestDTO'];
export type ParallelExecutionSummaryDTO = components['schemas']['ParallelExecutionSummaryDTO'];
export type ParallelExecutionDetailDTO = components['schemas']['ParallelExecutionDetailDTO'];
export type ParallelExecutionsResponse = components['schemas']['ParallelExecutionsResponse'];
export type ParallelOutputDTO = components['schemas']['ParallelOutputDTO'];
export type ParallelParticipantDTO = components['schemas']['ParallelParticipantDTO'];
export type SynthesisPresetDTO = components['schemas']['SynthesisPresetDTO'];
export type SynthesisPresetsResponse = components['schemas']['SynthesisPresetsResponse'];
export type RouterCatalogResponse = components['schemas']['RouterCatalogResponse'];
export type RouterModelCatalogEntryDTO = components['schemas']['RouterModelCatalogEntryDTO'];
export type SpaceDTO = components['schemas']['SpaceDTO'];

export interface PlaygroundOutput {
	id: string;
	participantID?: string;
	role: string;
	provider?: string;
	model?: string;
	stage: 'answer' | 'revision' | 'synthesis';
	round: number;
	content: string;
	status: ParallelExecutionStatusDTO;
}
