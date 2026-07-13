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
	error?: string;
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
