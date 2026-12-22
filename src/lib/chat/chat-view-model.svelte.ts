import { friendlyLoadError } from '#lib/dashboard/format.js';
import { isAPIError } from '#lib/api/errors.js';
import { parseStructuredAPIError, type StructuredAPIErrorCta } from '#lib/api/structured-error.js';
import { parseStreamEvent } from '#lib/chat/stream-events.js';
import { bumpLlmConfigVersion, readLlmConfigVersion } from '#lib/chat/llm-config-version.js';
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
} from '#lib/chat/types.js';
import { isStreamingPhase } from '#lib/chat/types.js';
import { guidedStart } from '#lib/onboarding/guided-start.svelte.js';
import { session } from '#lib/stores/session.svelte.js';
import { ChatRunFollower } from '#lib/chat/chat-run-follower.svelte.js';
import { shellActivity } from '#lib/shell/status.svelte.js';
import { SHIPPED } from '#lib/shipped-features.js';
import { PreviewStore } from '#lib/chat/preview-store.svelte.js';
import type { ToolTrailItem } from '#lib/chat/tool-trail.js';
import { MUSE_CELEBRATE_MS, museState, type MuseView } from '#lib/chat/muse-state.js';
import { messageOrigin } from '#lib/chat/proactive.js';
import { StandingTaskOffer } from '#lib/chat/standing-task-offer.svelte.js';
import { AssistantActions, type AssistantPath } from '#lib/chat/assistant-actions.svelte.js';
import { spacesVm } from '#lib/spaces/spaces-view-model.svelte.js';
import type { components } from '#lib/types/generated/api.js';

export type ChatAgentMode = components['schemas']['ChatAgentModeDTO'];

/** What this build can draw, for `X-LV-Client-Caps`. */
export const CLIENT_CAPS = SHIPPED.hermesAgents
	? 'chat.hermes_run, chat.app_actions'
	: 'chat.app_actions';
export type ChatAttachment = components['schemas']['ChatAttachmentDTO'];
import { telemetry } from '#lib/telemetry/posthog.js';
import {
	chooseExecution,
	localEndpointAvailable,
	streamLocalChat,
	type HybridExecutionProfile,
	type LocalEndpointConfiguration
} from '#lib/chat/hybrid-execution.js';
import { EncryptedLocalStore } from '#lib/chat/encrypted-local-store.js';
import { restoreSources } from '#lib/chat/restore-sources.js';
import { SvelteMap, SvelteSet, SvelteURLSearchParams } from 'svelte/reactivity';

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
	/** Live agent run for the turn in flight, when one escalated. */
	runFollower = $state<ChatRunFollower | null>(null);
	/** The run the current follower is on, so it can be deregistered from the
	 *  shell when the follower is dropped rather than finishing. */
	private followedRunID: string | null = null;
	private runSession = $state<string | null>(null);
	/** Whether a turn may escalate. `auto` lets the server decide, which is
	 *  the default; the other values are an explicit user override. */
	agentMode = $state<ChatAgentMode>('auto');
	/** Attachments staged for the next turn. Flattened into the prompt by the
	 *  server, so this is the wire shape rather than a display model. */
	stagedAttachments = $state<ChatAttachment[]>([]);
	/** Offered previews and the rail's open state. Owned here so it can be
	 *  cleared when the conversation changes. */
	readonly preview = new PreviewStore();
	/** The standing-task card offered for the newest turn, if any. */
	readonly standingTask = new StandingTaskOffer(
		() => session.api,
		() => this.conversationId
	);
	/** What the assistant did in the app on the newest turn. */
	readonly assistantActions = new AssistantActions(
		() => session.api,
		(resource) => {
			// The spaces list is shared state: reload it so a space made or
			// removed by asking shows without a page refresh. Notes and
			// memories are read by their pages when those open.
			if (resource.kind === 'space') void spacesVm.load();
		}
	);
	/** Set by the page: takes the user to a page the assistant opened. */
	onOpenPath?: (path: AssistantPath) => void;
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
	recoveryActions = $state<StructuredAPIErrorCta[]>([]);
	/** Seconds until an exhausted free-lane allowance resets, when the server says so. */
	recoveryRetryAfterSeconds = $state<number | null>(null);
	conversationId = $state<string | null>(null);
	isLoading = $state(false);
	hybridProfile = $state<HybridExecutionProfile>('balanced');
	hybridLocalFallbackEnabled = $state(true);
	hybridCloudFallbackEnabled = $state(true);
	syncLocalConversations = $state(true);
	localEndpoint = $state<LocalEndpointConfiguration | null>(null);
	executionLabel = $state<string | null>(null);
	/** The composer has focus. Hermie is "listening" while it does. */
	composerFocused = $state(false);
	/** Dictation is recording. The same "listening" as a focused composer. */
	voiceCapturing = $state(false);
	/** A turn just succeeded. Held for `MUSE_CELEBRATE_MS`, then dropped. */
	celebrating = $state(false);

	private celebrationTimer: ReturnType<typeof setTimeout> | null = null;
	private abortController: AbortController | null = null;
	private llmConfigVersion = readLlmConfigVersion();
	private readonly onConversationCreated?: (id: string) => void;
	private privateStore: EncryptedLocalStore | null = null;
	private hybridConfigurationLoaded = false;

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

	/** What the Muse header shows: Hermie's state and the line under his
	 *  name. The rules are in `muse-state.ts`; this only gathers the inputs. */
	get muse(): MuseView {
		return museState({
			phase: this.phase,
			lastTrailEvent: this.runFollower?.lastEvent ?? null,
			composerFocused: this.composerFocused || this.voiceCapturing,
			hasAnswerText: this.pendingAssistant.length > 0,
			celebrating: this.celebrating
		});
	}

	/** Starts the short celebration for a turn that finished well. */
	private celebrate(): void {
		this.clearCelebration();
		this.celebrating = true;
		this.celebrationTimer = setTimeout(() => {
			this.celebrationTimer = null;
			this.celebrating = false;
		}, MUSE_CELEBRATE_MS);
	}

	private clearCelebration(): void {
		if (this.celebrationTimer !== null) clearTimeout(this.celebrationTimer);
		this.celebrationTimer = null;
		this.celebrating = false;
	}

	get hasPendingAssistant(): boolean {
		return this.pendingAssistant.length > 0 || this.pendingSources.length > 0;
	}

	private applySendFailure(err: unknown): void {
		if (isAPIError(err) && err.kind === 'httpError') {
			const structured = parseStructuredAPIError(err.data);
			this.recoveryActions = structured?.cta ?? [];
			this.recoveryRetryAfterSeconds = structured?.retryAfterSeconds ?? null;
			this.phase = { failed: structured?.message ?? friendlyLoadError(err) };
			return;
		}
		this.recoveryActions = [];
		this.recoveryRetryAfterSeconds = null;
		this.phase = { failed: friendlyLoadError(err) };
	}

	async switchToManagedBrain(): Promise<void> {
		try {
			await session.api.request('/v1/me/preferences/llm', {
				method: 'PUT',
				body: {
					mode: 'managed',
					primaryProvider: 'openRouter',
					primaryModel: '',
					fallbackChain: []
				}
			});
			bumpLlmConfigVersion();
			this.recoveryActions = [];
			this.recoveryRetryAfterSeconds = null;
			this.phase = 'idle';
		} catch (err) {
			this.applySendFailure(err);
		}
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
					origin?: string | null;
					sourceLabel?: string | null;
					sourceMemoryIDs?: string[] | null;
					createdAt?: string;
				}>;
			}>(`/v1/conversations/${id}`);
			this.conversationId = detail.conversation.id;
			this.standingTask.clear();
			this.assistantActions.clear();
			this.messages = detail.messages.map((m) => ({
				id: m.id,
				role: m.role,
				content: m.content,
				origin: messageOrigin(m.origin),
				sourceLabel: m.sourceLabel ?? null,
				createdAt: m.createdAt
			}));
			// Chips arrive live only on the stream; rebuild them from the ids the
			// server kept. Off the critical path: the transcript shows first.
			void restoreSources(detail.messages, (memoryID) =>
				session.api.request<{ id: string; content: string; createdAt?: string | null }>(
					`/v1/memory/${encodeURIComponent(memoryID)}`
				)
			).then((byMessage) => {
				if (this.conversationId !== detail.conversation.id || byMessage.size === 0) return;
				this.messages = this.messages.map((message) =>
					byMessage.has(message.id) && !message.sources?.length
						? { ...message, sources: byMessage.get(message.id) }
						: message
				);
			});
		} catch (err) {
			this.error = friendlyLoadError(err);
		} finally {
			this.isLoading = false;
		}
	}

	reset(): void {
		this.cancelStream();
		this.clearCelebration();
		this.standingTask.clear();
		this.assistantActions.clear();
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
		this.recoveryActions = [];
		this.recoveryRetryAfterSeconds = null;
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

	/** Creates the offered job; on success Hermie says what he will watch. */
	async confirmStandingTask(): Promise<void> {
		const confirmation = await this.standingTask.confirm();
		if (confirmation) this.messages = [...this.messages, confirmation];
	}

	sendSuggestion(text: string): void {
		this.composer = text;
		void this.send();
	}

	async send(): Promise<void> {
		const content = this.composer.trim();
		if (!content || this.isStreaming) return;

		this.checkLlmConfigBump();
		this.clearCelebration();
		this.fallbackNotice = null;
		this.routing = null;
		this.routeUsage = null;
		this.parallelExecutionId = null;
		this.parallelStatus = null;
		this.parallelOutputs = [];
		this.pendingFollowUps = [];
		this.error = null;
		this.recoveryActions = [];
		this.recoveryRetryAfterSeconds = null;

		this.messages = [...this.messages, { id: newMessageId(), role: 'user', content }];
		this.composer = '';
		this.standingTask.clear();
		this.assistantActions.clear();
		this.phase = 'starting';
		this.pendingAssistant = '';
		this.pendingSources = [];

		await this.restoreHybridConfiguration();
		const localAvailable = this.localEndpoint
			? await localEndpointAvailable(this.localEndpoint)
			: false;
		const execution = chooseExecution(
			this.hybridProfile,
			localAvailable,
			navigator.onLine,
			this.multiModelEnabled,
			this.messages.reduce((length, message) => length + message.content.length, 0) < 32_000,
			this.hybridLocalFallbackEnabled,
			this.hybridCloudFallbackEnabled
		);
		// Jobs P3 — classify the turn for a recurring request in the
		// background, as iOS does. It is a cloud call, so Private mode (the
		// profile that promises nothing leaves the device) skips it.
		if (this.hybridProfile !== 'private') void this.standingTask.probe(content);
		if (execution === 'unavailable') {
			this.phase = {
				failed: 'Private mode needs a running local model and cannot use cloud-only tools.'
			};
			return;
		}
		if (execution === 'local' && this.localEndpoint) {
			await this.sendLocal(content, this.localEndpoint);
			return;
		}

		try {
			this.executionLabel = 'Cloud';
			// Drop any previous turn's run before this one can escalate, so a
			// stale follower cannot make this turn look delegated.
			this.stopFollowing();
			this.runFollower = null;
			this.runSession = null;
			const sentAttachments = this.stagedAttachments;
			this.stagedAttachments = [];
			const id = await this.ensureConversation();
			this.phase = 'streaming';
			this.abortController = new AbortController();

			await session.api.requestStream(`/v1/conversations/${id}/messages/stream`, {
				method: 'POST',
				// Declares that this build can skip a stream event type it does
				// not know. The server withholds the run pointer from anyone
				// who has not said so, because an intolerant client aborts the
				// whole stream on one unfamiliar frame.
				//
				// `chat.hermes_run` is claimed only while agent runs work: with it,
				// a message that starts "write" or "create" makes the server try
				// Hermes first and answer only once that has failed.
				//
				// `chat.app_actions` says this build draws `assistant_action`
				// frames and reloads what they changed, so the server may run
				// the space, note and memory tools on a plain chat turn.
				headers: { 'X-LV-Client-Caps': CLIENT_CAPS },
				body: {
					content,
					multiModel: this.multiModelEnabled
						? { enabled: true, strategy: this.multiModelStrategy }
						: undefined,
					agentMode: this.agentMode,
					attachments: sentAttachments.length > 0 ? sentAttachments : undefined
				},
				signal: this.abortController.signal,
				onEvent: (data) => this.handleStreamEvent(data)
			});

			if (this.pendingAssistant.length > 0 && this.phase === 'streaming') {
				this.finalizeAssistantTurn();
				this.celebrate();
			}
			// A delegated turn is still running on the run feed, so leaving the
			// phase alone keeps the composer disabled until the run ends.
			// Asked of the follower rather than the phase: the escalation
			// happens inside `onEvent`, which the compiler cannot see, and
			// "is a run in flight" is the thing actually being asked.
			if (!this.runFollower) this.phase = 'idle';
		} catch (err) {
			if (this.abortController?.signal.aborted) {
				if (this.pendingAssistant.length > 0) {
					this.finalizeAssistantTurn();
				}
				// A stream `error` frame sets the failure and then aborts to end
				// the read, which lands here. Overwriting it with `idle` erased
				// the failure the frame had just reported.
				if (typeof this.phase !== 'object') this.phase = 'idle';
				return;
			}
			this.applySendFailure(err);
			this.pendingAssistant = '';
			this.pendingSources = [];
		} finally {
			this.abortController = null;
		}
	}

	async setHybridConfiguration(
		profile: HybridExecutionProfile,
		endpoint: LocalEndpointConfiguration | null,
		localFallbackEnabled = true,
		cloudFallbackEnabled = true,
		syncLocalConversations = true
	): Promise<void> {
		this.hybridProfile = profile;
		this.localEndpoint = endpoint;
		this.hybridLocalFallbackEnabled = localFallbackEnabled;
		this.hybridCloudFallbackEnabled = cloudFallbackEnabled;
		this.syncLocalConversations = syncLocalConversations;
		this.hybridConfigurationLoaded = true;
		await this.localStore()?.put('hybrid-configuration', {
			profile,
			endpoint,
			localFallbackEnabled,
			cloudFallbackEnabled,
			syncLocalConversations
		});
	}

	private async restoreHybridConfiguration(): Promise<void> {
		if (this.hybridConfigurationLoaded) return;
		this.hybridConfigurationLoaded = true;
		const saved = await this.localStore()?.get<{
			profile: HybridExecutionProfile;
			endpoint: LocalEndpointConfiguration | null;
			localFallbackEnabled?: boolean;
			cloudFallbackEnabled?: boolean;
			syncLocalConversations?: boolean;
		}>('hybrid-configuration');
		if (saved) {
			this.hybridProfile = saved.profile;
			this.localEndpoint = saved.endpoint;
			this.hybridLocalFallbackEnabled = saved.localFallbackEnabled ?? true;
			this.hybridCloudFallbackEnabled = saved.cloudFallbackEnabled ?? true;
			this.syncLocalConversations = saved.syncLocalConversations ?? true;
		}
		try {
			const preferences = await session.api.request<{
				profile: HybridExecutionProfile;
				localFallbackEnabled: boolean;
				cloudFallbackEnabled: boolean;
				syncLocalConversations: boolean;
			}>('/v1/me/preferences/hybrid-execution');
			this.hybridProfile = preferences.profile;
			this.hybridLocalFallbackEnabled = preferences.localFallbackEnabled;
			this.hybridCloudFallbackEnabled = preferences.cloudFallbackEnabled;
			this.syncLocalConversations = preferences.syncLocalConversations;
		} catch {
			// Device settings remain authoritative while offline.
		}
	}

	private localStore(): EncryptedLocalStore | null {
		if (typeof indexedDB === 'undefined') return null;
		this.privateStore ??= new EncryptedLocalStore();
		return this.privateStore;
	}

	private async sendLocal(content: string, endpoint: LocalEndpointConfiguration): Promise<void> {
		let prepared:
			| {
					executionID: string;
					messages: Array<{ role: ChatMessage['role']; content: string }>;
					sources: QueryHitDTO[];
			  }
			| undefined;
		try {
			if (this.hybridProfile !== 'private') await this.synchronizeLocalMemories();
			this.phase = 'streaming';
			this.abortController = new AbortController();
			let prompt = this.messages.map(({ role, content: messageContent }) => ({
				role,
				content: messageContent
			}));
			let degradedContext = false;
			if (this.hybridProfile !== 'private' && this.syncLocalConversations) {
				try {
					const id = await this.ensureConversation();
					const response = await session.api.request<{
						executionID: string;
						messages: Array<{ role: ChatMessage['role']; content: string }>;
						sources: QueryHitDTO[];
					}>(`/v1/conversations/${id}/messages/prepare`, {
						method: 'POST',
						body: { content }
					});
					prepared = response;
					prompt = response.messages;
					this.pendingSources = response.sources;
				} catch {
					degradedContext = true;
					const cached = await this.localMemoryContext(content);
					if (cached) prompt = [{ role: 'system', content: cached }, ...prompt];
				}
			} else if (this.hybridProfile !== 'private') {
				const cached = await this.localMemoryContext(content);
				if (cached) prompt = [{ role: 'system', content: cached }, ...prompt];
			}
			this.executionLabel = degradedContext
				? `Offline local · ${endpoint.model}`
				: !this.syncLocalConversations
					? `Device-only · ${endpoint.model}`
					: `${this.hybridProfile === 'private' ? 'Private' : 'Local'} · ${endpoint.model}`;
			await streamLocalChat(
				endpoint,
				prompt,
				(token) => {
					this.pendingAssistant += token;
				},
				this.abortController.signal
			);
			if (prepared && this.conversationId) {
				await session.api.request(`/v1/conversations/${this.conversationId}/messages/commit`, {
					method: 'POST',
					body: {
						executionID: prepared.executionID,
						content: this.pendingAssistant,
						location: 'local_endpoint',
						provider: endpoint.kind,
						model: endpoint.model
					}
				});
			}
			this.finalizeAssistantTurn();
			this.phase = 'idle';
			this.celebrate();
		} catch (err) {
			if (prepared && this.conversationId) {
				await this.cancelPreparedExecution(this.conversationId, prepared.executionID);
			}
			if (this.abortController?.signal.aborted) {
				if (this.pendingAssistant) this.finalizeAssistantTurn();
				this.phase = 'idle';
			} else {
				this.applySendFailure(err);
			}
		} finally {
			this.abortController = null;
		}
	}

	private async synchronizeLocalMemories(): Promise<void> {
		const store = this.localStore();
		if (!store) return;
		try {
			const cursor = await store.get<string>('hybrid-memory-cursor');
			const query = new SvelteURLSearchParams({ limit: '500' });
			if (cursor) query.set('cursor', cursor);
			const response = await session.api.request<{
				memories: Array<{ id: string; content: string; updatedAt: string }>;
				deletedIDs: string[];
				nextCursor?: string;
			}>(`/v1/memory/local-sync?${query}`);
			const existing =
				(await store.get<Array<{ id: string; content: string; updatedAt: string }>>(
					'hybrid-memories'
				)) ?? [];
			const values = new SvelteMap(existing.map((memory) => [memory.id, memory]));
			for (const id of response.deletedIDs) values.delete(id);
			for (const memory of response.memories) values.set(memory.id, memory);
			await store.put('hybrid-memories', [...values.values()]);
			if (response.nextCursor) await store.put('hybrid-memory-cursor', response.nextCursor);
		} catch {
			// Existing encrypted memories remain available offline.
		}
	}

	private async localMemoryContext(query: string): Promise<string | null> {
		const memories =
			(await this.localStore()?.get<Array<{ content: string }>>('hybrid-memories')) ?? [];
		const terms = new SvelteSet(query.toLocaleLowerCase().split(/\W+/).filter(Boolean));
		const ranked = memories
			.map((memory) => ({
				memory,
				score: memory.content
					.toLocaleLowerCase()
					.split(/\W+/)
					.filter((word) => terms.has(word)).length
			}))
			.filter(({ score }) => score > 0)
			.sort((left, right) => right.score - left.score)
			.slice(0, 5)
			.map(({ memory }) => memory.content);
		return ranked.length ? `Relevant local memories:\n\n${ranked.join('\n\n')}` : null;
	}

	private async cancelPreparedExecution(
		conversationId: string,
		executionId: string
	): Promise<void> {
		try {
			await session.api.request(
				`/v1/conversations/${conversationId}/local-executions/${executionId}`,
				{ method: 'DELETE' }
			);
		} catch {
			// The server expires abandoned executions; cancellation is best-effort.
		}
	}

	/**
	 * Tears down everything this view model has in flight, for a closed or
	 * evicted tab. The server keeps running an escalated turn and persists its
	 * answer regardless; this only stops *this* tab from following it, and
	 * deregisters the run so the shell stops reporting it.
	 */
	dispose(): void {
		this.cancelStream();
		this.clearCelebration();
		this.stopFollowing();
		this.runFollower = null;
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
			case 'assistantAction':
				this.assistantActions.receive(event.action);
				break;
			case 'hermesRun':
				// The turn escalated. The chat stream is about to close; the
				// answer and the tool trail arrive on the run's own feed.
				this.runSession = event.ref.sessionID ?? null;
				this.followRun(event.ref.runID, event.ref.afterSeq ?? 0);
				break;
			case 'done':
				// NOT the end of a delegated turn. Finalizing here would
				// commit an empty assistant bubble and leave the run's answer
				// with nowhere to land.
				if (this.phase === 'delegated') break;
				this.finalizeAssistantTurn();
				this.phase = 'idle';
				this.celebrate();
				this.openAssistantPath();
				break;
			case 'error':
				this.pendingAssistant = '';
				this.pendingSources = [];
				// The same buttons an HTTP refusal offers; none for a plain error.
				this.recoveryActions = event.cta ?? [];
				this.recoveryRetryAfterSeconds = null;
				this.phase = { failed: event.message };
				this.abortController?.abort();
				break;
			default:
				break;
		}
	}

	/// Follows an escalated turn to its end.
	///
	/// The run feed is a second connection, opened because it is the only one
	/// with a durable cursor: the chat stream cannot resume, so a dropped
	/// connection there would lose the answer. See `ChatRunFollower`.
	private followRun(runID: string, afterSeq: number): void {
		this.stopFollowing();
		const follower = new ChatRunFollower(runID, session.api);
		this.runFollower = follower;
		this.followedRunID = runID;
		this.phase = 'delegated';

		// The shell shows this while the user is somewhere else. Registered here
		// rather than inside the follower, which stays free of global imports.
		shellActivity.begin({
			runID,
			conversationID: this.conversationId,
			startedAt: Date.now()
		});

		void follower.follow(afterSeq).then(() => {
			// The run is over wherever the user happens to be, so it stops being
			// live shell state even if they have moved on to another turn.
			shellActivity.end(runID);
			// Only settle the turn if this is still the run on screen. A user
			// who sent another message, or switched conversation, has already
			// moved on and must not have an old answer land on top of it.
			if (this.runFollower !== follower) return;
			this.followedRunID = null;
			this.commitRunAnswer(follower);
			// Only a run that says it completed earns the celebration: a
			// cancelled, lost or failed one reached `finished` too.
			if (follower.lastEvent?.event === 'run.completed') this.celebrate();
		});
	}

	/// Drops the current follower and stops reporting its run to the shell.
	///
	/// `stop()` alone leaves the run registered: the follower's promise settles
	/// without reaching the `.then` above, so nothing would ever deregister it
	/// and the status bar would claim an agent was working forever.
	private stopFollowing(): void {
		this.runFollower?.stop();
		if (this.followedRunID) shellActivity.end(this.followedRunID);
		this.followedRunID = null;
	}

	/// Turns the finished run into an ordinary assistant message, so the
	/// transcript reads the same whether or not the turn escalated.
	private commitRunAnswer(follower: ChatRunFollower): void {
		const answer = follower.answer.trim();
		if (answer.length > 0) {
			this.pendingAssistant = answer;
			this.finalizeAssistantTurn();
		}
		this.phase = typeof follower.phase === 'object' ? { failed: follower.phase.failed } : 'idle';
	}

	/// The trail for the turn in flight. Empty when nothing escalated.
	get toolTrail(): ToolTrailItem[] {
		return this.runFollower?.trail ?? [];
	}

	/// The run's answer as it streams, for the live bubble.
	get delegatedAnswer(): string {
		return this.runFollower?.answer ?? '';
	}

	/// The Hermes session behind the turn in flight. Artifacts are keyed by
	/// session, so this is what scopes the artifact strip to this turn.
	get runSessionID(): string | null {
		return this.runSession;
	}

	/// Answers a tool that is waiting on the user.
	async respondToApproval(choice: string): Promise<void> {
		const follower = this.runFollower;
		if (!follower) return;
		await session.api.request(`/v1/hermes/runs/${follower.runID}/approval`, {
			method: 'POST',
			body: { choice }
		});
	}

	/// Stops an escalated turn. The run keeps its own record; this ends our
	/// interest in it and frees the composer.
	async stopRun(): Promise<void> {
		const follower = this.runFollower;
		if (!follower) return;
		follower.stop();
		try {
			await session.api.request(`/v1/hermes/runs/${follower.runID}/stop`, { method: 'POST' });
		} catch {
			// Already finished, or unreachable. Either way the user asked to
			// stop watching, and that has happened.
		}
		this.commitRunAnswer(follower);
	}

	/** Opens the page the turn's `openScreen` named, now that its reply is in. */
	private openAssistantPath(): void {
		const path = this.assistantActions.takePath();
		if (path) this.onOpenPath?.(path);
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
		// The activation moment for the funnel: the first grounded answer this
		// user has ever received on the web. Once per user per browser.
		telemetry.captureOnce('web_chat_first_answer', {
			sources: this.pendingSources.length,
			execution: this.executionLabel ?? undefined
		});
		// Guided step 3 is taught at this composer, and the server latches
		// `firstQueryCompleted` when it finishes a reply. This only brings the
		// next poll forward — unlike the telemetry above it is not once-ever,
		// because the step may be opened on any answer, and it is a no-op when
		// no step is open.
		void guidedStart(session.api, session.activeVaultId).noteLocalAction();
		this.pendingAssistant = '';
		this.pendingSources = [];
		this.pendingFollowUps = [];
	}

	private reduceParallelEvent(event: import('#lib/chat/types.js').ParallelStreamEventDTO): void {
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
