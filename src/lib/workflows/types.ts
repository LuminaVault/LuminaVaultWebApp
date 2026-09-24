import type { components } from '#lib/types/generated/api.js';
export type WorkflowTriggerKind = 'manual' | 'chat' | 'schedule' | 'webhook';
export type WorkflowNodeKind =
	| 'trigger'
	| 'llm'
	| 'skill'
	| 'memorySearch'
	| 'memoryWrite'
	| 'template'
	| 'condition'
	| 'approval'
	| 'parallel'
	| 'forEach'
	| 'whileLoop'
	| 'output';

export interface WorkflowWebhookCredentialDTO {
	hookID: string;
	path: string;
	secret: string;
}
export type WorkflowRunStatus =
	| 'queued'
	| 'running'
	| 'waitingForApproval'
	| 'paused'
	| 'succeeded'
	| 'failed'
	| 'cancelled'
	| 'timedOut';

export interface WorkflowNodeDTO {
	id: string;
	kind: WorkflowNodeKind;
	name: string;
	x: number;
	y: number;
	configuration: Record<string, string>;
}
export interface WorkflowEdgeDTO {
	id: string;
	sourceNodeID: string;
	sourcePort: string;
	targetNodeID: string;
	targetPort: string;
}
export interface WorkflowDefinitionDTO {
	schemaVersion: number;
	trigger: WorkflowTriggerKind;
	triggerConfiguration: Record<string, string>;
	nodes: WorkflowNodeDTO[];
	edges: WorkflowEdgeDTO[];
}
export interface WorkflowSummaryDTO {
	id: string;
	name: string;
	descriptionText?: string;
	enabled: boolean;
	trigger: WorkflowTriggerKind;
	draftRevision: number;
	publishedVersion?: number;
	lastRunStatus?: WorkflowRunStatus;
	lastRunAt?: string;
	pendingApprovalCount: number;
	isLegacyJob: boolean;
	createdAt: string;
	updatedAt: string;
}
export interface WorkflowDetailDTO {
	workflow: WorkflowSummaryDTO;
	definition: WorkflowDefinitionDTO;
}
export interface WorkflowRunDTO {
	id: string;
	workflowID: string;
	workflowName: string;
	version: number;
	status: WorkflowRunStatus;
	trigger: WorkflowTriggerKind;
	createdAt: string;
	startedAt?: string;
	endedAt?: string;
	error?: string;
	pauseReason?: WorkflowPauseReason;
	managedSpendUsdMicros?: number;
	managedSpendLimitUsdMicros?: number;
	nodeRuns: WorkflowNodeRunDTO[];
}

export type WorkflowNodeRunStatus =
	| 'pending'
	| 'running'
	| 'waitingForApproval'
	| 'succeeded'
	| 'failed'
	| 'skipped'
	| 'cancelled';
export type WorkflowPauseReason =
	| 'runSpendLimit'
	| 'dailySpendLimit'
	| 'monthlySpendLimit'
	| 'globalSpendLimit'
	| 'providerUnavailable';
export interface WorkflowNodeRunDTO {
	id: string;
	nodeID: string;
	nodeName: string;
	status: WorkflowNodeRunStatus;
	attempt: number;
	startedAt?: string;
	endedAt?: string;
	outputPreview?: string;
	error?: string;
	provider?: string;
	model?: string;
	tokensIn?: number;
	tokensOut?: number;
	managedCostUsdMicros?: number;
}
export interface WorkflowApprovalDTO {
	id: string;
	runID: string;
	workflowID: string;
	workflowName: string;
	nodeID: string;
	title: string;
	message?: string;
	expiresAt: string;
	createdAt: string;
}

export type WorkflowRunEventKind =
	| 'runQueued'
	| 'runStarted'
	| 'nodeStarted'
	| 'nodeOutput'
	| 'nodeCompleted'
	| 'approvalRequired'
	| 'runPaused'
	| 'runCompleted'
	| 'runFailed'
	| 'runCancelled';
export interface WorkflowRunEventDTO {
	id: number;
	runID: string;
	kind: WorkflowRunEventKind;
	nodeID?: string;
	message?: string;
	data: Record<string, string>;
	createdAt: string;
}
export interface WorkflowVersionDTO {
	id: string;
	workflowID: string;
	version: number;
	definition: WorkflowDefinitionDTO;
	createdAt: string;
}
export interface WorkflowValidationIssueDTO {
	id: string;
	code: string;
	message: string;
	nodeID?: string;
}
export interface WorkflowTemplateDTO {
	id: string;
	name: string;
	descriptionText: string;
	category: string;
	definition: WorkflowDefinitionDTO;
}
export interface WorkflowLimitsDTO {
	/**
	 * Sourced from the generated spec, so a new tier cannot silently go
	 * missing here — TypeScript has no exhaustiveness check to catch a stale
	 * literal union the way Swift's `switch` does on the other two clients.
	 */
	tier: components['schemas']['WorkflowLimitsDTO']['tier'];
	canAuthor: boolean;
	activeRuns: number;
	activeRunLimit: number;
	minimumScheduleMinutes: number;
	perRunLimitUsdMicros: number;
	dailyLimitUsdMicros: number;
	dailySpentUsdMicros: number;
	monthlyLimitUsdMicros: number;
	monthlySpentUsdMicros: number;
	managedInferenceAvailable: boolean;
	freeFallbackActive: boolean;
}
