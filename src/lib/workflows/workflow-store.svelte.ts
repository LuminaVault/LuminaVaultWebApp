import { session } from '#lib/stores/session.svelte.js';
import type {
	WorkflowApprovalDTO,
	WorkflowDefinitionDTO,
	WorkflowDetailDTO,
	WorkflowLimitsDTO,
	WorkflowRunDTO,
	WorkflowSummaryDTO,
	WorkflowTemplateDTO
} from './types';

export class WorkflowStore {
	workflows = $state<WorkflowSummaryDTO[]>([]);
	runs = $state<WorkflowRunDTO[]>([]);
	approvals = $state<WorkflowApprovalDTO[]>([]);
	templates = $state<WorkflowTemplateDTO[]>([]);
	limits = $state<WorkflowLimitsDTO | null>(null);
	loading = $state(false);
	error = $state<string | null>(null);

	async load(): Promise<void> {
		this.loading = true;
		this.error = null;
		try {
			const [templates, limits] = await Promise.all([
				session.api.request<{ templates: WorkflowTemplateDTO[] }>('/v1/workflow-templates'),
				session.api.request<WorkflowLimitsDTO>('/v1/workflows/limits')
			]);
			this.templates = templates.templates;
			this.limits = limits;

			if (limits.tier === 'trial') {
				this.workflows = [];
				this.runs = [];
				this.approvals = [];
				return;
			}

			const [workflows, runs, approvals] = await Promise.all([
				session.api.request<{ workflows: WorkflowSummaryDTO[] }>('/v1/workflows'),
				session.api.request<{ runs: WorkflowRunDTO[] }>('/v1/workflows/runs'),
				limits.canAuthor
					? session.api.request<{ approvals: WorkflowApprovalDTO[] }>('/v1/workflows/approvals')
					: Promise.resolve({ approvals: [] })
			]);
			this.workflows = workflows.workflows;
			this.runs = runs.runs;
			this.approvals = approvals.approvals;
		} catch (error) {
			this.error = error instanceof Error ? error.message : 'Could not load workflows.';
		} finally {
			this.loading = false;
		}
	}

	async create(): Promise<WorkflowDetailDTO> {
		const triggerID = crypto.randomUUID();
		const definition: WorkflowDefinitionDTO = {
			schemaVersion: 1,
			trigger: 'manual',
			triggerConfiguration: {},
			nodes: [
				{ id: triggerID, kind: 'trigger', name: 'Manual trigger', x: 80, y: 180, configuration: {} }
			],
			edges: []
		};
		return session.api.request<WorkflowDetailDTO>('/v1/workflows', {
			method: 'POST',
			body: { name: 'Untitled workflow', definition }
		});
	}

	async instantiateTemplate(templateID: string): Promise<WorkflowDetailDTO> {
		return session.api.request<WorkflowDetailDTO>(
			`/v1/workflow-templates/${templateID}/instantiate`,
			{ method: 'POST', body: {} }
		);
	}

	async runTemplate(templateID: string): Promise<WorkflowRunDTO> {
		const run = await session.api.request<WorkflowRunDTO>(
			`/v1/workflow-templates/${templateID}/runs`,
			{ method: 'POST', body: { input: {} } }
		);
		await this.load();
		return run;
	}

	async decide(id: string, approved: boolean, memoryIDs: string[] = []): Promise<void> {
		await session.api.request(`/v1/workflows/approvals/${id}/decision`, {
			method: 'POST',
			body: { approved, memoryIDs }
		});
		await this.load();
	}
}

export const workflowStore = new WorkflowStore();
