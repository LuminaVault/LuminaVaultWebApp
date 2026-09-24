import { session } from '#lib/stores/session.svelte.js';
import type { WorkflowLimitsDTO, WorkflowRunDTO, WorkflowRunEventDTO } from './types';

const terminal = new Set(['succeeded', 'failed', 'cancelled', 'timedOut', 'paused']);

export class WorkflowRunMonitor {
	run = $state<WorkflowRunDTO | null>(null);
	events = $state<WorkflowRunEventDTO[]>([]);
	loading = $state(false);
	error = $state<string | null>(null);
	connected = $state(false);
	canControl = $state(false);
	private abort?: AbortController;

	constructor(readonly runID: string) {}

	async load(): Promise<void> {
		this.loading = true;
		this.error = null;
		try {
			const [run, response, limits] = await Promise.all([
				session.api.request<WorkflowRunDTO>(`/v1/workflows/runs/${this.runID}`),
				session.api.request<{ events: WorkflowRunEventDTO[] }>(
					`/v1/workflows/runs/${this.runID}/events`
				),
				session.api.request<WorkflowLimitsDTO>('/v1/workflows/limits')
			]);
			this.run = run;
			this.events = response.events;
			this.canControl = limits.canAuthor;
			if (!terminal.has(run.status)) void this.stream();
		} catch (error) {
			this.error = error instanceof Error ? error.message : 'Could not load this workflow run.';
		} finally {
			this.loading = false;
		}
	}

	async refresh(): Promise<void> {
		this.run = await session.api.request<WorkflowRunDTO>(`/v1/workflows/runs/${this.runID}`);
	}

	async cancel(): Promise<void> {
		await session.api.request(`/v1/workflows/runs/${this.runID}/cancel`, { method: 'POST' });
		await this.refresh();
		this.stop();
	}

	async retry(): Promise<WorkflowRunDTO> {
		return session.api.request<WorkflowRunDTO>(`/v1/workflows/runs/${this.runID}/retry`, {
			method: 'POST'
		});
	}

	async resume(): Promise<void> {
		this.run = await session.api.request<WorkflowRunDTO>(
			`/v1/workflows/runs/${this.runID}/resume`,
			{ method: 'POST' }
		);
		void this.stream();
	}

	stop(): void {
		this.abort?.abort();
		this.abort = undefined;
		this.connected = false;
	}

	private async stream(): Promise<void> {
		this.stop();
		this.abort = new AbortController();
		const cursor = this.events.at(-1)?.id ?? 0;
		this.connected = true;
		try {
			await session.api.requestStream(
				`/v1/workflows/runs/${this.runID}/events/stream?after=${cursor}`,
				{
					signal: this.abort.signal,
					timeoutMs: 70_000,
					onEvent: (bytes) => {
						const event = JSON.parse(new TextDecoder().decode(bytes)) as WorkflowRunEventDTO;
						if (!this.events.some((item) => item.id === event.id)) this.events.push(event);
						void this.refresh();
					}
				}
			);
		} catch (error) {
			if (!this.abort.signal.aborted) {
				this.error = error instanceof Error ? error.message : 'Live updates disconnected.';
			}
		} finally {
			this.connected = false;
		}
	}
}
