import { friendlyLoadError } from '$lib/dashboard/format';
import { session } from '$lib/stores/session.svelte';
import type {
	AgentClientKind,
	AgentConnectionDTO,
	AgentConnectionIssuedResponse,
	AgentConnectionSetupDTO,
	AgentConnectionsListResponse
} from '$lib/settings/mcp-setup';

export class AgentConnectionsViewModel {
	connections = $state<AgentConnectionDTO[]>([]);
	preview = $state<AgentConnectionSetupDTO | null>(null);
	issued = $state<AgentConnectionIssuedResponse | null>(null);
	nameInput = $state('');
	selectedKind = $state<AgentClientKind>('claude_code');
	isLoading = $state(false);
	isWorking = $state(false);
	error = $state<string | null>(null);

	async load(): Promise<void> {
		this.isLoading = true;
		this.error = null;
		try {
			const [list, preview] = await Promise.all([
				session.api.request<AgentConnectionsListResponse>('/v1/me/agent-connections'),
				session.api.request<AgentConnectionSetupDTO>(
					`/v1/me/agent-connections/preview?clientKind=${this.selectedKind}`
				)
			]);
			this.connections = list.connections;
			this.preview = preview;
		} catch (err) {
			this.error = friendlyLoadError(err);
		} finally {
			this.isLoading = false;
		}
	}

	async selectKind(kind: AgentClientKind): Promise<void> {
		this.selectedKind = kind;
		try {
			this.preview = await session.api.request<AgentConnectionSetupDTO>(
				`/v1/me/agent-connections/preview?clientKind=${kind}`
			);
		} catch (err) {
			this.error = friendlyLoadError(err);
		}
	}

	async create(): Promise<void> {
		const name = this.nameInput.trim();
		if (!name) {
			this.error = 'Give this connection a name, so you know which one to revoke later.';
			return;
		}
		this.isWorking = true;
		this.error = null;
		try {
			this.issued = await session.api.request<AgentConnectionIssuedResponse>(
				'/v1/me/agent-connections',
				{
					method: 'POST',
					bodyEncoding: 'json',
					body: { name, clientKind: this.selectedKind }
				}
			);
			this.nameInput = '';
			const list = await session.api.request<AgentConnectionsListResponse>(
				'/v1/me/agent-connections'
			);
			this.connections = list.connections;
		} catch (err) {
			this.error = friendlyLoadError(err);
		} finally {
			this.isWorking = false;
		}
	}

	dismissIssued(): void {
		this.issued = null;
	}

	async revoke(id: string): Promise<void> {
		this.isWorking = true;
		this.error = null;
		try {
			await session.api.request(`/v1/me/agent-connections/${id}`, { method: 'DELETE' });
			if (this.issued?.connection.id === id) this.issued = null;
			const list = await session.api.request<AgentConnectionsListResponse>(
				'/v1/me/agent-connections'
			);
			this.connections = list.connections;
		} catch (err) {
			this.error = friendlyLoadError(err);
		} finally {
			this.isWorking = false;
		}
	}
}

export function createAgentConnectionsViewModel(): AgentConnectionsViewModel {
	return new AgentConnectionsViewModel();
}
