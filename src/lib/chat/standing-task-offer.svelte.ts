/**
 * The standing-task card's state for one chat: the proposal on offer, the
 * Confirm request in flight, and its failure.
 *
 * Kept out of `ChatViewModel` so the flow is testable against a fake API
 * without the session store behind it. Only the newest turn may put a card
 * up: each probe gets a token, and a classification that comes back after a
 * newer turn (or a reset) is dropped.
 */

import { friendlyLoadError } from '#lib/dashboard/format.js';
import type { ChatMessage } from '#lib/chat/types.js';
import {
	createJob,
	detectJob,
	jobConfirmationMessage,
	type JobProposal,
	type JobsApi
} from '#lib/chat/standing-task.js';

export class StandingTaskOffer {
	proposal = $state<JobProposal | null>(null);
	busy = $state(false);
	error = $state<string | null>(null);

	private probeToken = 0;

	constructor(
		private readonly api: () => JobsApi,
		/** The chat this offer lives in, so the job links back to it. */
		private readonly conversationId: () => string | null = () => null
	) {}

	/** Classifies `text` in the background. Never throws. */
	async probe(text: string): Promise<void> {
		this.clear();
		const token = this.probeToken;
		const trimmed = text.trim();
		if (!trimmed) return;
		const proposal = await detectJob(this.api(), trimmed);
		if (token !== this.probeToken || !proposal) return;
		this.proposal = proposal;
	}

	/** Creates the job. Resolves to the agent's confirmation message, or
	 *  `null` when nothing was created (the card then shows why). */
	async confirm(): Promise<ChatMessage | null> {
		const proposal = this.proposal;
		if (!proposal || this.busy) return null;
		this.busy = true;
		this.error = null;
		try {
			const skill = await createJob(this.api(), proposal, this.conversationId());
			if (this.proposal !== proposal) return null;
			this.proposal = null;
			return jobConfirmationMessage(proposal, skill);
		} catch (err) {
			this.error = friendlyLoadError(err, 'Could not create the standing task.');
			return null;
		} finally {
			this.busy = false;
		}
	}

	dismiss(): void {
		this.clear();
	}

	/** Drops the card and invalidates any classification still in flight. */
	clear(): void {
		this.probeToken += 1;
		this.proposal = null;
		this.error = null;
	}
}
