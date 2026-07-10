import { friendlyLoadError } from '$lib/dashboard/format';
import { parseStreamEvent } from '$lib/chat/stream-events';
import { readLlmConfigVersion } from '$lib/chat/llm-config-version';
import type {
	ChatMessage,
	ChatPhase,
	ConversationDTO,
	LiveParallelOutput,
	ParallelExecutionStatusDTO,
	ParallelStrategyDTO,
	ProviderFallbackNoticeDTO,
	QueryHitDTO,
	RouterRoutingEventDTO,
	RouterUsageDTO
} from '$lib/chat/types';
import { isStreamingPhase } from '$lib/chat/types';
import { session } from '$lib/stores/session.svelte';

function newMessageId(): string {
	return crypto.randomUUID();
}

export interface ChatViewModelOptions {
	conversationId?: string;
	onConversationCreated?: (id: string) => void;
}

export class ChatViewModel {
	messages = $state<ChatMessage[]>([]);
	phase = $state<ChatPhase>('idle');
	composer = $state('');
	pendingAssistant = $state('');
	pendingSources = $state<QueryHitDTO[]>([]);
	pendingFollowUps = $state<string[]>([]);
	fallbackNotice = $state<ProviderFallbackNoticeDTO | null>(null);
	routing = $state<RouterRoutingEventDTO | null>(null);
	routeUsage = $state<RouterUsageDTO | null>(null);
	multiModelEnabled = $state(false);
	multiModelStrategy = $state<ParallelStrategyDTO>('auto');
	parallelExecutionId = $state<string | null>(null);
	parallelStatus = $state<ParallelExecutionStatusDTO | null>(null);
	parallelOutputs = $state<LiveParallelOutput[]>([]);
	error = $state<string | null>(null);
	conversationId = $state<string | null>(null);
	isLoading = $state(false);

	private abortController: AbortController | null = null;
	private llmConfigVersion = readLlmConfigVersion();
	private readonly onConversationCreated?: (id: string) => void;

	constructor(options: ChatViewModelOptions = {}) {
		this.conversationId = options.conversationId ?? null;
		this.onConversationCreated = options.onConversationCreated;
	}

	get isStreaming(): boolean {
		return isStreamingPhase(this.phase);
	}

	get canSend(): boolean {
		return this.composer.trim().length > 0 && !this.isStreaming && this.phase !== 'starting';
	}

	get hasPendingAssistant(): boolean {
		return this.pendingAssistant.length > 0 || this.pendingSources.length > 0;
	}

	async loadConversation(id: string): Promise<void> {
		this.isLoading = true;
		this.error = null;
		try {
			const detail = await session.api.request<{
				conversation: ConversationDTO;
				messages: Array<{
					id: string;
					role: ChatMessage['role'];
					content: string;
				}>;
			}>(`/v1/conversations/${id}`);
			this.conversationId = detail.conversation.id;
			this.messages = detail.messages.map((m) => ({
				id: m.id,
				role: m.role,
				content: m.content
			}));
		} catch (err) {
			this.error = friendlyLoadError(err);
		} finally {
			this.isLoading = false;
		}
	}

	reset(): void {
		this.cancelStream();
		this.messages = [];
		this.composer = '';
		this.pendingAssistant = '';
		this.pendingSources = [];
		this.pendingFollowUps = [];
		this.fallbackNotice = null;
		this.routing = null;
		this.routeUsage = null;
		this.parallelExecutionId = null;
		this.parallelStatus = null;
		this.parallelOutputs = [];
		this.error = null;
		this.phase = 'idle';
		this.conversationId = null;
	}

	checkLlmConfigBump(): boolean {
		const current = readLlmConfigVersion();
		if (current !== this.llmConfigVersion && this.messages.length > 0 && !this.isStreaming) {
			this.llmConfigVersion = current;
			this.reset();
			return true;
		}
		this.llmConfigVersion = current;
		return false;
	}

	sendSuggestion(text: string): void {
		this.composer = text;
		void this.send();
	}

	async send(): Promise<void> {
		const content = this.composer.trim();
		if (!content || this.isStreaming) return;

		this.checkLlmConfigBump();
		this.fallbackNotice = null;
		this.routing = null;
		this.routeUsage = null;
		this.parallelExecutionId = null;
		this.parallelStatus = null;
		this.parallelOutputs = [];
		this.pendingFollowUps = [];
		this.error = null;

		this.messages = [...this.messages, { id: newMessageId(), role: 'user', content }];
		this.composer = '';
		this.phase = 'starting';
		this.pendingAssistant = '';
		this.pendingSources = [];

		try {
			const id = await this.ensureConversation();
			this.phase = 'streaming';
			this.abortController = new AbortController();

			await session.api.requestStream(`/v1/conversations/${id}/messages/stream`, {
				method: 'POST',
				body: {
					content,
					multiModel: this.multiModelEnabled
						? { enabled: true, strategy: this.multiModelStrategy }
						: undefined
				},
				signal: this.abortController.signal,
				onEvent: (data) => this.handleStreamEvent(data)
			});

			if (this.pendingAssistant.length > 0 && this.phase === 'streaming') {
				this.finalizeAssistantTurn();
			}
			this.phase = 'idle';
		} catch (err) {
			if (this.abortController?.signal.aborted) {
				if (this.pendingAssistant.length > 0) {
					this.finalizeAssistantTurn();
				}
				this.phase = 'idle';
				return;
			}
			this.phase = { failed: friendlyLoadError(err) };
			this.pendingAssistant = '';
			this.pendingSources = [];
		} finally {
			this.abortController = null;
		}
	}

	cancelStream(): void {
		this.abortController?.abort();
		this.abortController = null;
	}

	private async ensureConversation(): Promise<string> {
		if (this.conversationId) return this.conversationId;

		const created = await session.api.request<ConversationDTO>('/v1/conversations', {
			method: 'POST',
			body: {}
		});
		this.conversationId = created.id;
		this.onConversationCreated?.(created.id);
		return created.id;
	}

	private handleStreamEvent(data: Uint8Array): void {
		const event = parseStreamEvent(data);

		switch (event.kind) {
			case 'source':
				this.pendingSources = [...this.pendingSources, event.hit];
				break;
			case 'token':
				this.pendingAssistant += event.delta;
				break;
			case 'summary':
				if (event.text.length > 0) {
					this.pendingAssistant = event.text;
				}
				break;
			case 'followUps':
				this.pendingFollowUps = event.suggestions;
				break;
			case 'fallback':
				this.fallbackNotice = event.notice;
				break;
			case 'routing':
				this.routing = event.routing;
				break;
			case 'usage':
				this.routeUsage = event.usage;
				break;
			case 'parallel':
				this.reduceParallelEvent(event.progress);
				break;
			case 'done':
				this.finalizeAssistantTurn();
				this.phase = 'idle';
				break;
			case 'error':
				this.pendingAssistant = '';
				this.pendingSources = [];
				this.phase = { failed: event.message };
				this.abortController?.abort();
				break;
			default:
				break;
		}
	}

	private finalizeAssistantTurn(): void {
		const content = this.pendingAssistant.trim();
		if (content.length === 0) {
			this.pendingAssistant = '';
			this.pendingSources = [];
			this.pendingFollowUps = [];
			return;
		}

		this.messages = [
			...this.messages,
			{
				id: newMessageId(),
				role: 'assistant',
				content,
				sources: this.pendingSources.length > 0 ? [...this.pendingSources] : undefined,
				followUps: this.pendingFollowUps.length > 0 ? [...this.pendingFollowUps] : undefined,
				parallelExecutionID: this.parallelExecutionId ?? undefined
			}
		];
		this.pendingAssistant = '';
		this.pendingSources = [];
		this.pendingFollowUps = [];
	}

	private reduceParallelEvent(event: import('$lib/chat/types').ParallelStreamEventDTO): void {
		this.parallelExecutionId = event.executionID;
		if (event.status) this.parallelStatus = event.status;
		if (!event.outputID) return;

		const index = this.parallelOutputs.findIndex((output) => output.id === event.outputID);
		if (index >= 0) {
			const current = this.parallelOutputs[index];
			this.parallelOutputs[index] = {
				...current,
				content: current.content + (event.delta ?? ''),
				status: event.status ?? current.status
			};
			this.parallelOutputs = [...this.parallelOutputs];
			return;
		}

		this.parallelOutputs = [
			...this.parallelOutputs,
			{
				id: event.outputID,
				participantID: event.participantID,
				role: event.role ?? 'Model',
				provider: event.route?.provider,
				model: event.route?.model,
				stage: event.stage ?? 'answer',
				round: event.round ?? 1,
				content: event.delta ?? '',
				status: event.status ?? 'running'
			}
		];
	}
}

export function createChatViewModel(options?: ChatViewModelOptions): ChatViewModel {
	return new ChatViewModel(options);
}
