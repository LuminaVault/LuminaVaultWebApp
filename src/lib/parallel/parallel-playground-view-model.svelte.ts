import { friendlyLoadError } from '#lib/dashboard/format.js';
import { parseStreamEvent } from '#lib/chat/stream-events.js';
import { session } from '#lib/stores/session.svelte.js';
import type {
	ParallelExecutionDetailDTO,
	ParallelExecutionsResponse,
	ParallelExecutionStatusDTO,
	ParallelParticipantDTO,
	ParallelStrategyDTO,
	PlaygroundOutput,
	RouterCatalogResponse,
	RouterModelCatalogEntryDTO,
	SpaceDTO,
	SynthesisPresetDTO,
	SynthesisPresetsResponse
} from './types';

export class ParallelPlaygroundViewModel {
	prompt = $state('');
	strategy = $state<ParallelStrategyDTO>('auto');
	selectedModelIds = $state<string[]>([]);
	synthesisModelId = $state('');
	synthesisPrompt = $state('');
	selectedPresetId = $state('');
	selectedSpaceId = $state('');
	catalog = $state<RouterCatalogResponse | null>(null);
	spaces = $state<SpaceDTO[]>([]);
	presets = $state<SynthesisPresetDTO[]>([]);
	history = $state<ParallelExecutionsResponse['executions']>([]);
	outputs = $state<PlaygroundOutput[]>([]);
	synthesizedAnswer = $state('');
	executionId = $state<string | null>(null);
	status = $state<ParallelExecutionStatusDTO | null>(null);
	loading = $state(true);
	running = $state(false);
	error = $state<string | null>(null);

	private abortController: AbortController | null = null;

	get selectedModels(): RouterModelCatalogEntryDTO[] {
		return (this.catalog?.models ?? []).filter((model) =>
			this.selectedModelIds.includes(modelId(model))
		);
	}

	get canRun(): boolean {
		return this.prompt.trim().length > 0 && this.selectedModels.length >= 2 && !this.running;
	}

	get estimatedInputCostMicros(): number {
		const tokens = Math.max(1, Math.ceil(this.prompt.length / 4));
		return this.selectedModels.reduce(
			(total, model) =>
				total + Math.ceil((tokens * (model.inputPerMillionUsdMicros ?? 0)) / 1_000_000),
			0
		);
	}

	async load(): Promise<void> {
		this.loading = true;
		this.error = null;
		try {
			const [catalog, history, presets, spaces] = await Promise.all([
				session.api.request<RouterCatalogResponse>('/v1/router/catalog'),
				session.api.request<ParallelExecutionsResponse>('/v1/router/parallel/executions'),
				session.api.request<SynthesisPresetsResponse>('/v1/router/synthesis-presets'),
				session.api.request<{ spaces: SpaceDTO[] }>('/v1/spaces').catch(() => ({ spaces: [] }))
			]);
			this.catalog = catalog;
			this.history = history.executions;
			this.presets = presets.presets;
			this.spaces = spaces.spaces;
			const defaults = catalog.models.slice(0, 3).map(modelId);
			this.selectedModelIds = defaults;
			this.synthesisModelId = defaults[0] ?? '';
		} catch (error) {
			this.error = friendlyLoadError(error);
		} finally {
			this.loading = false;
		}
	}

	toggleModel(id: string): void {
		if (this.selectedModelIds.includes(id)) {
			if (this.selectedModelIds.length > 2) {
				this.selectedModelIds = this.selectedModelIds.filter((value) => value !== id);
			}
			return;
		}
		if (this.selectedModelIds.length < 4) this.selectedModelIds = [...this.selectedModelIds, id];
	}

	async run(): Promise<void> {
		if (!this.canRun) return;
		this.outputs = [];
		this.synthesizedAnswer = '';
		this.executionId = null;
		this.status = 'running';
		this.error = null;
		this.running = true;
		const controller = new AbortController();
		this.abortController = controller;
		try {
			const request = this.makeRequest();
			await session.api.requestStream('/v1/router/parallel/executions/stream', {
				method: 'POST',
				body: request,
				signal: controller.signal,
				timeoutMs: 180_000,
				onEvent: (data) => this.handleEvent(data)
			});
			await this.refreshHistory();
		} catch (error) {
			if (!controller.signal.aborted) this.error = friendlyLoadError(error);
		} finally {
			this.running = false;
			if (this.abortController === controller) this.abortController = null;
		}
	}

	cancel(): void {
		this.abortController?.abort();
		this.abortController = null;
		this.running = false;
		this.status = 'cancelled';
	}

	async openHistory(id: string): Promise<void> {
		this.error = null;
		try {
			const detail = await session.api.request<ParallelExecutionDetailDTO>(
				`/v1/router/parallel/executions/${id}`
			);
			this.executionId = detail.summary.id;
			this.prompt = detail.prompt;
			this.strategy = detail.summary.strategy;
			this.status = detail.summary.status;
			this.synthesizedAnswer = detail.synthesizedAnswer ?? '';
			this.outputs = detail.outputs.map((output) => ({
				id: output.id,
				participantID: output.participantID,
				role: output.role,
				provider: output.route.provider,
				model: output.route.model,
				stage: output.stage,
				round: output.round,
				content: output.content,
				status: output.status === 'ok' ? 'completed' : 'failed'
			}));
		} catch (error) {
			this.error = friendlyLoadError(error);
		}
	}

	async deleteHistory(id: string): Promise<void> {
		await session.api.request(`/v1/router/parallel/executions/${id}`, { method: 'DELETE' });
		this.history = this.history.filter((execution) => execution.id !== id);
	}

	async savePreset(name: string): Promise<void> {
		const prompt = this.synthesisPrompt.trim();
		if (!name.trim() || !prompt) return;
		const preset = await session.api.request<SynthesisPresetDTO>('/v1/router/synthesis-presets', {
			method: 'POST',
			body: { name: name.trim(), prompt }
		});
		this.presets = [preset, ...this.presets];
		this.selectedPresetId = preset.id;
	}

	applyPreset(id: string): void {
		this.selectedPresetId = id;
		const preset = this.presets.find((item) => item.id === id);
		if (preset) this.synthesisPrompt = preset.prompt;
	}

	private makeRequest() {
		const roles = rolesFor(this.strategy);
		const participants: ParallelParticipantDTO[] = this.selectedModels.map((model, index) => ({
			id: crypto.randomUUID(),
			role: roles[index] ?? `Model ${index + 1}`,
			route: { provider: model.provider, model: model.model }
		}));
		const synthesis = this.catalog?.models.find(
			(model) => modelId(model) === this.synthesisModelId
		);
		return {
			prompt: this.prompt.trim(),
			strategy: this.strategy,
			participants,
			synthesisRoute: synthesis
				? { provider: synthesis.provider, model: synthesis.model }
				: undefined,
			synthesisPrompt: this.synthesisPrompt.trim() || undefined,
			synthesisPresetID: this.selectedPresetId || undefined,
			spaceID: this.selectedSpaceId || undefined
		};
	}

	private handleEvent(data: Uint8Array): void {
		const event = parseStreamEvent(data);
		if (event.kind === 'token') {
			this.synthesizedAnswer += event.delta;
			return;
		}
		if (event.kind === 'error') {
			this.error = event.message;
			return;
		}
		if (event.kind !== 'parallel') return;
		const progress = event.progress;
		this.executionId = progress.executionID;
		if (progress.status) this.status = progress.status;
		if (!progress.outputID) return;
		const index = this.outputs.findIndex((output) => output.id === progress.outputID);
		if (index >= 0) {
			const output = this.outputs[index];
			this.outputs[index] = {
				...output,
				content: output.content + (progress.delta ?? ''),
				status: progress.status ?? output.status
			};
			this.outputs = [...this.outputs];
		} else {
			this.outputs = [
				...this.outputs,
				{
					id: progress.outputID,
					participantID: progress.participantID,
					role: progress.role ?? 'Model',
					provider: progress.route?.provider,
					model: progress.route?.model,
					stage: progress.stage ?? 'answer',
					round: progress.round ?? 1,
					content: progress.delta ?? '',
					status: progress.status ?? 'running'
				}
			];
		}
	}

	private async refreshHistory(): Promise<void> {
		this.history = (
			await session.api.request<ParallelExecutionsResponse>('/v1/router/parallel/executions')
		).executions;
	}
}

function modelId(model: RouterModelCatalogEntryDTO): string {
	return `${model.provider}:${model.model}`;
}

function rolesFor(strategy: ParallelStrategyDTO): string[] {
	if (strategy === 'specialist') return ['Architect', 'Implementer', 'Reviewer', 'Tester'];
	if (strategy === 'debate') return ['Advocate', 'Skeptic', 'Analyst', 'Arbiter'];
	return ['Analyst', 'Skeptic', 'Practical advisor', 'Editor'];
}

export function createParallelPlaygroundViewModel(): ParallelPlaygroundViewModel {
	return new ParallelPlaygroundViewModel();
}
