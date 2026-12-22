/**
 * What the assistant did in the app on a chat turn: a chip for each change it
 * made, and a card for each one it asks about first.
 *
 * The server sends these as `assistant_action` frames, and only to a client
 * that declared `chat.app_actions`. Kept out of `ChatViewModel` so the confirm
 * flow is testable against a fake API. The types are written here rather than
 * read from the generated API types until those are regenerated from a server
 * release that has the frame.
 */

import { friendlyLoadError } from '#lib/dashboard/format.js';

export type AssistantResourceKind = 'space' | 'vaultFile' | 'memory';
export type AssistantChange = 'created' | 'updated' | 'deleted' | 'moved';

export interface AssistantResource {
	kind: AssistantResourceKind | (string & {});
	id?: string | null;
	change: AssistantChange | (string & {});
}

export interface AssistantAction {
	id: string;
	kind: 'done' | 'needsConfirm' | 'needsPermission' | 'openScreen' | (string & {});
	summary: string;
	screen?: string | null;
	memoryID?: string | null;
	spaceID?: string | null;
	expiresAt?: string | null;
	resource?: AssistantResource | null;
}

export interface AssistantResolution {
	status: 'confirmed' | 'cancelled' | 'failed' | 'expired' | 'alreadyResolved' | (string & {});
	message: string;
}

export interface AssistantApi {
	request<T>(path: string, options?: { method?: string }): Promise<T>;
}

/** A frame payload that is safe to draw, or `null`. */
export function parseAssistantAction(payload: unknown): AssistantAction | null {
	if (!payload || typeof payload !== 'object') return null;
	const action = payload as Partial<AssistantAction>;
	if (typeof action.id !== 'string' || typeof action.kind !== 'string') return null;
	if (typeof action.summary !== 'string') return null;
	return action as AssistantAction;
}

/** A page of the web app the assistant can open, as the router names it. */
export type AssistantPath =
	| 'spaces'
	| `spaces/${string}`
	| 'home'
	| 'brain'
	| 'insights'
	| 'settings'
	| 'settings/data-access';

/** Where an `openScreen` goes in the web app, or `null` for a screen the web
 *  app has no page for. */
export function assistantScreenPath(action: AssistantAction): AssistantPath | null {
	if (action.kind !== 'openScreen') return null;
	switch (action.screen) {
		case 'space':
			return action.spaceID ? `spaces/${action.spaceID}` : 'spaces';
		case 'spaces':
			return 'spaces';
		case 'home':
			return 'home';
		case 'brain':
			return 'brain';
		case 'insights':
			return 'insights';
		case 'settings':
			return 'settings';
		case 'dataAccess':
			return 'settings/data-access';
		default:
			return null;
	}
}

export class AssistantActions {
	/** The newest turn's chips and cards, in the order the server sent them. */
	actions = $state<AssistantAction[]>([]);
	resolutions = $state<Record<string, AssistantResolution>>({});
	errors = $state<Record<string, string>>({});
	busy = $state<Record<string, boolean>>({});
	/** The page the newest turn asked to open, taken once the turn ends. */
	private pendingPath: AssistantPath | null = null;
	/** Bumped by `clear`, so an answer for a turn that is gone is dropped. */
	private generation = 0;

	constructor(
		private readonly api: () => AssistantApi,
		/** A space, a note or a memory changed: at once for a chip, and after
		 *  the server confirms a card. */
		private readonly onChange: (resource: AssistantResource) => void = () => {}
	) {}

	get chips(): AssistantAction[] {
		return this.actions.filter((a) => a.kind === 'done');
	}

	get cards(): AssistantAction[] {
		return this.actions.filter((a) => a.kind === 'needsConfirm');
	}

	receive(action: AssistantAction): void {
		if (this.actions.some((a) => a.id === action.id)) return;
		if (action.kind === 'openScreen') {
			this.pendingPath = assistantScreenPath(action) ?? this.pendingPath;
			return;
		}
		// Device permissions belong to the phone. Unknown kinds draw nothing.
		if (action.kind !== 'done' && action.kind !== 'needsConfirm') return;
		this.actions = [...this.actions, action];
		if (action.kind === 'done' && action.resource) this.onChange(action.resource);
	}

	/** The page to open now that the turn ended, if it asked for one and no
	 *  card is still waiting for an answer. */
	takePath(): AssistantPath | null {
		const path = this.pendingPath;
		this.pendingPath = null;
		if (!path) return null;
		const waiting = this.cards.some((a) => !this.resolutions[a.id]);
		return waiting ? null : path;
	}

	confirm(action: AssistantAction): Promise<void> {
		return this.resolve(action, 'confirm');
	}

	cancel(action: AssistantAction): Promise<void> {
		return this.resolve(action, 'cancel');
	}

	private async resolve(action: AssistantAction, verb: 'confirm' | 'cancel'): Promise<void> {
		if (this.busy[action.id] || this.resolutions[action.id]) return;
		const generation = this.generation;
		this.busy = { ...this.busy, [action.id]: true };
		this.errors = { ...this.errors, [action.id]: '' };
		try {
			const resolution = await this.api().request<AssistantResolution>(
				`/v1/assistant/actions/${action.id}/${verb}`,
				{ method: 'POST' }
			);
			if (generation !== this.generation) return;
			this.resolutions = { ...this.resolutions, [action.id]: resolution };
			if (resolution.status === 'confirmed' && action.resource) this.onChange(action.resource);
		} catch (err) {
			if (generation !== this.generation) return;
			this.errors = {
				...this.errors,
				[action.id]: friendlyLoadError(err, 'Could not do that. Try again.')
			};
		} finally {
			if (generation === this.generation) this.busy = { ...this.busy, [action.id]: false };
		}
	}

	/** A new turn, or another thread: nothing here belongs to it. */
	clear(): void {
		this.generation += 1;
		this.actions = [];
		this.resolutions = {};
		this.errors = {};
		this.busy = {};
		this.pendingPath = null;
	}
}
