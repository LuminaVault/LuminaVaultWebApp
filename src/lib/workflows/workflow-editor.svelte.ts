import { session } from '$lib/stores/session.svelte';
import type {
	WorkflowDefinitionDTO,
	WorkflowDetailDTO,
	WorkflowNodeKind,
	WorkflowRunDTO,
	WorkflowValidationIssueDTO,
	WorkflowVersionDTO,
	WorkflowWebhookCredentialDTO
} from './types';

export class WorkflowEditor {
	detail = $state<WorkflowDetailDTO | null>(null);
	selectedNodeID = $state<string | null>(null);
	loading = $state(false);
	saving = $state(false);
	error = $state<string | null>(null);
	validationIssues = $state<WorkflowValidationIssueDTO[]>([]);
	versions = $state<WorkflowVersionDTO[]>([]);

	constructor(readonly id: string) {}
	get selectedNode() {
		return this.detail?.definition.nodes.find((node) => node.id === this.selectedNodeID) ?? null;
	}
	async load() {
		this.loading = true;
		try {
			this.detail = await session.api.request(`/v1/workflows/${this.id}`);
		} catch (e) {
			this.error = e instanceof Error ? e.message : 'Could not load workflow.';
		} finally {
			this.loading = false;
		}
	}
	addNode(kind: WorkflowNodeKind) {
		if (!this.detail) return;
		const id = crypto.randomUUID();
		this.detail.definition.nodes.push({
			id,
			kind,
			name: labels[kind],
			x: 340 + this.detail.definition.nodes.length * 36,
			y: 140 + this.detail.definition.nodes.length * 72,
			configuration: {}
		});
		this.selectedNodeID = id;
	}
	removeSelected() {
		if (!this.detail || !this.selectedNodeID) return;
		this.detail.definition.nodes = this.detail.definition.nodes.filter(
			(node) => node.id !== this.selectedNodeID
		);
		this.detail.definition.edges = this.detail.definition.edges.filter(
			(edge) =>
				edge.sourceNodeID !== this.selectedNodeID && edge.targetNodeID !== this.selectedNodeID
		);
		this.selectedNodeID = null;
	}
	async save() {
		if (!this.detail) return;
		this.saving = true;
		try {
			this.detail = await session.api.request(`/v1/workflows/${this.id}/draft`, {
				method: 'PUT',
				body: {
					name: this.detail.workflow.name,
					descriptionText: this.detail.workflow.descriptionText,
					enabled: this.detail.workflow.enabled,
					expectedRevision: this.detail.workflow.draftRevision,
					definition: this.detail.definition
				}
			});
		} finally {
			this.saving = false;
		}
	}
	async publish() {
		await this.save();
		this.detail = await session.api.request(`/v1/workflows/${this.id}/publish`, { method: 'POST' });
	}
	async run(): Promise<WorkflowRunDTO> {
		return session.api.request<WorkflowRunDTO>(`/v1/workflows/${this.id}/runs`, {
			method: 'POST',
			body: { input: {} }
		});
	}
	async validate() {
		if (!this.detail) return false;
		const result = await session.api.request<{
			valid: boolean;
			issues: WorkflowValidationIssueDTO[];
		}>('/v1/workflows/validate', { method: 'POST', body: this.detail.definition });
		this.validationIssues = result.issues;
		return result.valid;
	}
	async loadVersions() {
		const response = await session.api.request<{ versions: WorkflowVersionDTO[] }>(
			`/v1/workflows/${this.id}/versions`
		);
		this.versions = response.versions;
	}
	async restore(version: number) {
		this.detail = await session.api.request<WorkflowDetailDTO>(
			`/v1/workflows/${this.id}/versions/${version}/restore`,
			{ method: 'POST' }
		);
	}
	async rotateWebhook() {
		return session.api.request<WorkflowWebhookCredentialDTO>(
			`/v1/workflows/${this.id}/webhook/rotate`,
			{ method: 'POST' }
		);
	}
}

export const labels: Record<WorkflowNodeKind, string> = {
	trigger: 'Trigger',
	llm: 'Ask an LLM',
	skill: 'Run a tool',
	memorySearch: 'Search memory',
	memoryWrite: 'Save memory',
	template: 'Compose text',
	condition: 'Condition',
	approval: 'Ask for approval',
	parallel: 'Run in parallel',
	forEach: 'For each item',
	whileLoop: 'While condition',
	output: 'Output'
};
