import { session } from '$lib/stores/session.svelte';
import type {
	WorkflowApprovalDTO,
	WorkflowDefinitionDTO,
	WorkflowDetailDTO,
	WorkflowRunDTO,
	WorkflowSummaryDTO
} from './types';

export class WorkflowStore {
	workflows = $state<WorkflowSummaryDTO[]>([]);
	runs = $state<WorkflowRunDTO[]>([]);
	approvals = $state<WorkflowApprovalDTO[]>([]);
	loading = $state(false);
	error = $state<string | null>(null);

	async load(): Promise<void> {
		this.loading = true;
		this.error = null;
		try {
			const [workflows, runs, approvals] = await Promise.all([
				session.api.request<{ workflows: WorkflowSummaryDTO[] }>('/v1/workflows'),
				session.api.request<{ runs: WorkflowRunDTO[] }>('/v1/workflows/runs'),
				session.api.request<{ approvals: WorkflowApprovalDTO[] }>('/v1/workflows/approvals')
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

	async decide(id: string, approved: boolean): Promise<void> {
		await session.api.request(`/v1/workflows/approvals/${id}/decision`, {
			method: 'POST',
			body: { approved }
		});
		await this.load();
	}
}

export const workflowStore = new WorkflowStore();
