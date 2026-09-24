import { friendlyLoadError } from '#lib/dashboard/format.js';
import { session } from '#lib/stores/session.svelte.js';
import type {
	ConnectionDiagnosticEventDTO,
	ConnectionSummaryDTO,
	ConnectionsSummaryResponse,
	ConnectionsTestAllResponse
} from '#lib/settings/types.js';

class ConnectionsViewModel {
	connections = $state<ConnectionSummaryDTO[]>([]);
	events = $state<ConnectionDiagnosticEventDTO[]>([]);
	isLoading = $state(false);
	isTesting = $state(false);
	error = $state<string | null>(null);
	checkedAt = $state<string | null>(null);

	async load(): Promise<void> {
		this.isLoading = true;
		this.error = null;
		try {
			const summary = await session.api.request<ConnectionsSummaryResponse>('/v1/me/connections');
			this.connections = summary.connections;
			this.checkedAt = summary.checkedAt ?? null;
			const events = await session.api.request<{ events: ConnectionDiagnosticEventDTO[] }>(
				'/v1/me/connections/events?limit=20'
			);
			this.events = events.events;
		} catch (err) {
			this.error = friendlyLoadError(err);
		} finally {
			this.isLoading = false;
		}
	}

	async testAll(): Promise<void> {
		this.isTesting = true;
		this.error = null;
		try {
			await session.api.request<ConnectionsTestAllResponse>('/v1/me/connections/test-all', {
				method: 'POST'
			});
			await this.load();
		} catch (err) {
			this.error = friendlyLoadError(err);
		} finally {
			this.isTesting = false;
		}
	}
}

export function createConnectionsViewModel(): ConnectionsViewModel {
	return new ConnectionsViewModel();
}
