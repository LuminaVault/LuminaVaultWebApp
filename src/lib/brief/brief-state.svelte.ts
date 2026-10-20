/**
 * The daily brief as live state: the cards, a reaction on each, and the
 * open commitments its open-loops card shows. Plus `CommitmentList`, the
 * "See all" view of commitments by state.
 *
 * Owned by `/today/brief`. The Home row only needs the card count and reads
 * the endpoint itself, so it never pulls in this module or the toast.
 */

import { toast } from 'svelte-sonner';
import {
	commitmentFailure,
	commitmentToast,
	FEEDBACK_FAILED,
	fetchBrief,
	fetchCommitments,
	optimistic,
	sendCardFeedback,
	updateCommitment,
	withoutId,
	type Brief,
	type BriefApi,
	type BriefCard,
	type BriefFeedbackAction,
	type BriefNotifier,
	type BriefReaction,
	type Commitment,
	type CommitmentState
} from './brief';

export const toastNotifier: BriefNotifier = {
	success: (message) => void toast.success(message),
	error: (message, description) => void toast.error(message, description ? { description } : {})
};

export interface BriefStateOptions {
	api: BriefApi;
	notify?: BriefNotifier;
}

type LoadStatus = 'loading' | 'loaded' | 'failed';

export class BriefState {
	brief = $state<Brief | null>(null);
	/** The brief's cards still on screen, in server order. */
	cards = $state<BriefCard[]>([]);
	/** 👍 / 👎 by card id, as last sent. */
	reactions = $state<Record<string, BriefReaction>>({});
	/** Open commitments, read only when a card points at one. */
	openCommitments = $state<Commitment[]>([]);
	status = $state<LoadStatus>('loading');

	#api: BriefApi;
	#notify: BriefNotifier;

	constructor(options: BriefStateOptions) {
		this.#api = options.api;
		this.#notify = options.notify ?? toastNotifier;
	}

	async load(date?: string): Promise<void> {
		try {
			const brief = await fetchBrief(this.#api, date);
			this.brief = brief;
			this.cards = brief?.cards ?? [];
			this.reactions = {};
			this.status = 'loaded';
		} catch {
			// Keep whatever was showing on a failed refresh.
			if (this.status !== 'loaded') this.status = 'failed';
			return;
		}
		await this.loadCommitments();
	}

	/**
	 * Re-reads the open list when a card points at a commitment. A failure
	 * leaves the card on its own text: the brief still reads without actions.
	 */
	async loadCommitments(): Promise<void> {
		const wanted = this.cards.some((card) => card.refs.some((ref) => ref.kind === 'commitment'));
		if (!wanted) {
			this.openCommitments = [];
			return;
		}
		try {
			this.openCommitments = await fetchCommitments(this.#api, 'open');
		} catch {
			// The card falls back to its body.
		}
	}

	/** True when the server took it. Dismiss removes the card; 👍 / 👎 mark it. */
	async react(cardId: string, action: BriefFeedbackAction): Promise<boolean> {
		const brief = this.brief;
		if (!brief || !this.cards.some((card) => card.id === cardId)) return false;
		const send = () => sendCardFeedback(this.#api, brief.id, cardId, action);
		const failure = () => FEEDBACK_FAILED;

		if (action === 'dismiss') {
			const { next, restore } = withoutId(this.cards, cardId);
			return optimistic({
				apply: () => (this.cards = next),
				rollback: () => (this.cards = restore(this.cards)),
				send,
				notify: this.#notify,
				failure
			});
		}

		const previous = this.reactions[cardId];
		if (previous === action) return true;
		return optimistic({
			apply: () => (this.reactions = { ...this.reactions, [cardId]: action }),
			rollback: () => {
				// Only undo our own mark: a later click may have replaced it.
				if (this.reactions[cardId] !== action) return;
				const next = { ...this.reactions };
				if (previous) next[cardId] = previous;
				else delete next[cardId];
				this.reactions = next;
			},
			send,
			notify: this.#notify,
			failure
		});
	}

	/** Done or dropped from the open-loops card. True when the server took it. */
	async closeCommitment(id: string, state: Exclude<CommitmentState, 'open'>): Promise<boolean> {
		if (!this.openCommitments.some((item) => item.id === id)) return false;
		const { next, restore } = withoutId(this.openCommitments, id);
		return optimistic({
			apply: () => (this.openCommitments = next),
			rollback: () => (this.openCommitments = restore(this.openCommitments)),
			send: () => updateCommitment(this.#api, id, state),
			notify: this.#notify,
			success: commitmentToast(state),
			failure: commitmentFailure
		});
	}
}

export interface CommitmentListOptions extends BriefStateOptions {
	/** After the server took a change, so other views can re-read. */
	onchange?: () => void;
}

/** Commitments by state, for "See all". Moving one takes it out of the list shown. */
export class CommitmentList {
	filter = $state<CommitmentState>('open');
	items = $state<Commitment[]>([]);
	status = $state<LoadStatus>('loading');

	#api: BriefApi;
	#notify: BriefNotifier;
	#onchange: (() => void) | undefined;
	#request = 0;

	constructor(options: CommitmentListOptions) {
		this.#api = options.api;
		this.#notify = options.notify ?? toastNotifier;
		this.#onchange = options.onchange;
	}

	async show(filter: CommitmentState): Promise<void> {
		const request = ++this.#request;
		this.filter = filter;
		this.status = 'loading';
		try {
			const items = await fetchCommitments(this.#api, filter);
			// A later tab switch won; this answer is for a list no longer shown.
			if (request !== this.#request) return;
			this.items = items;
			this.status = 'loaded';
		} catch {
			if (request === this.#request) this.status = 'failed';
		}
	}

	/** True when the server took it. A 409 on reopen says why. */
	async move(id: string, state: CommitmentState): Promise<boolean> {
		if (state === this.filter || !this.items.some((item) => item.id === id)) return false;
		const { next, restore } = withoutId(this.items, id);
		const request = this.#request;
		const ok = await optimistic({
			apply: () => (this.items = next),
			// A tab switch since then replaced the list; there is nothing to put back.
			rollback: () => {
				if (request === this.#request) this.items = restore(this.items);
			},
			send: () => updateCommitment(this.#api, id, state),
			notify: this.#notify,
			success: commitmentToast(state),
			failure: commitmentFailure
		});
		if (ok) this.#onchange?.();
		return ok;
	}
}
