/**
 * The daily brief: a short run of cards with an end, and the commitments
 * ("open loops") the brief shows.
 *
 * The server composes the brief once a day after the `daily-brief` skill
 * runs and stores it per local day. The client only reads it and reacts:
 *
 * - `GET /v1/me/brief[?date=]` → `{ brief: Brief | null }`. No brief is an
 *   answer, not an error.
 * - `POST /v1/me/brief/{briefId}/cards/{cardId}/feedback { action }` → 204.
 *   👍 / 👎 reorder later briefs; dismiss hides the card. A second reaction
 *   replaces the first, so there is no "undo" call.
 * - `GET /v1/me/commitments?state=` and `PATCH /v1/me/commitments/{id}
 *   { state }`. Reopening into a duplicate open commitment is a 409.
 *
 * Every action is optimistic and a refusal puts things back and says so.
 * iOS opens the same brief from `luminavault://brief`; the web route is
 * `BRIEF_PATH`.
 */

import type { ApiClient } from '#lib/api/client.js';
import { isAPIError } from '#lib/api/errors.js';
import { friendlyLoadError } from '#lib/dashboard/format.js';
import { withoutId } from '#lib/learned/learned.js';
import { parityEndpoints } from '#lib/parity/endpoints.js';
import type { components } from '#lib/types/generated/api.js';

/** Shared with "What I learned": take one item out, and put it back where it was. */
export { withoutId };

export type Brief = components['schemas']['BriefDTO'];
export type BriefCard = components['schemas']['BriefCardDTO'];
export type BriefCardRef = components['schemas']['BriefCardRefDTO'];
export type BriefCardKind = components['schemas']['BriefCardKind'];
export type BriefResponse = components['schemas']['MeBriefResponse'];
export type BriefFeedbackAction = components['schemas']['BriefCardFeedbackAction'];
export type Commitment = components['schemas']['CommitmentDTO'];
export type CommitmentState = components['schemas']['CommitmentState'];
export type CommitmentsResponse = components['schemas']['CommitmentsResponse'];

/** 👍 or 👎. Dismiss is not a reaction that stays on screen; it removes the card. */
export type BriefReaction = Exclude<BriefFeedbackAction, 'dismiss'>;

/** What the requests need: one method of `ApiClient`, so tests can stub it. */
export type BriefApi = Pick<ApiClient, 'request'>;

/** Where the outcome is said. `svelte-sonner` in the app; a spy in tests. */
export interface BriefNotifier {
	success(message: string): void;
	error(message: string, description?: string): void;
}

export const BRIEF_EMPTY = 'No brief yet today. It arrives after your morning run.';
export const FEEDBACK_FAILED = "Couldn't save that — try again.";
export const COMMITMENT_FAILED = "Couldn't update that — try again.";
export const COMMITMENT_DUPLICATE =
	'That one is already open — finish or drop the open copy first.';

const KNOWN_KINDS: ReadonlySet<string> = new Set<BriefCardKind>([
	'today',
	'openLoops',
	'toRevisit',
	'learned',
	'onYourMind',
	'weather',
	'inbox',
	'other'
]);

function isKnownKind(kind: string): kind is BriefCardKind {
	return KNOWN_KINDS.has(kind);
}

/** The server may add kinds; anything this client doesn't know renders as `other`. */
export function cardKind(kind: string): BriefCardKind {
	return isKnownKind(kind) ? kind : 'other';
}

/** "1 card" / "4 cards". */
export function cardCountLabel(count: number): string {
	return `${count} ${count === 1 ? 'card' : 'cards'}`;
}

/** The Home row only invites a read of the brief in the morning. */
export function isMorning(now: Date = new Date()): boolean {
	return now.getHours() < 12;
}

/** The memory a ref opens in `/memories`, or `null` for refs with no web view. */
export function refMemoryId(ref: BriefCardRef): string | null {
	return ref.kind === 'memory' ? ref.id : null;
}

/**
 * The commitments an open-loops card points at, in the card's order, out of
 * the open list. One that is done or dropped since the brief was composed is
 * not open any more, so it doesn't come back.
 */
export function cardCommitments(card: BriefCard, open: readonly Commitment[]): Commitment[] {
	const byId = new Map(open.map((commitment) => [commitment.id, commitment]));
	return card.refs
		.filter((ref) => ref.kind === 'commitment')
		.map((ref) => byId.get(ref.id))
		.filter((commitment): commitment is Commitment => commitment !== undefined);
}

/**
 * "Tuesday, October 20" for the brief's `yyyy-MM-dd`. The date is the user's
 * local day, not an instant: parsed with `new Date()` it would be UTC
 * midnight and read as the day before anywhere west of Greenwich.
 */
export function formatBriefDate(day: string, locale?: string): string {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
	if (!match) return '';
	const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
	return new Intl.DateTimeFormat(locale, {
		weekday: 'long',
		month: 'long',
		day: 'numeric'
	}).format(date);
}

/** "Due Oct 24", or `''` without a due date. */
export function formatDue(iso: string | undefined, locale?: string): string {
	if (!iso) return '';
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '';
	return `Due ${new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(date)}`;
}

export function commitmentToast(state: CommitmentState): string {
	switch (state) {
		case 'done':
			return 'Marked done';
		case 'dropped':
			return 'Dropped';
		case 'open':
			return 'Reopened';
	}
}

/** A 409 from `PATCH /v1/me/commitments/{id}`: reopening would duplicate one. */
export function isConflict(error: unknown): boolean {
	return isAPIError(error) && error.kind === 'httpError' && error.statusCode === 409;
}

export async function fetchBrief(api: BriefApi, date?: string): Promise<Brief | null> {
	const response = await api.request<BriefResponse>(parityEndpoints.brief.get(date));
	return response.brief ?? null;
}

export function sendCardFeedback(
	api: BriefApi,
	briefId: string,
	cardId: string,
	action: BriefFeedbackAction
): Promise<unknown> {
	return api.request(parityEndpoints.brief.feedback(briefId, cardId), {
		method: 'POST',
		body: { action }
	});
}

export async function fetchCommitments(
	api: BriefApi,
	state: CommitmentState | 'all' = 'open'
): Promise<Commitment[]> {
	const response = await api.request<CommitmentsResponse>(parityEndpoints.commitments.list(state));
	return response.items ?? [];
}

export function updateCommitment(
	api: BriefApi,
	id: string,
	state: CommitmentState
): Promise<Commitment> {
	return api.request<Commitment>(parityEndpoints.commitments.update(id), {
		method: 'PATCH',
		body: { state }
	});
}

export interface OptimisticOptions {
	/** Show the result now, before the server has it. */
	apply: () => void;
	/** Undo exactly what `apply` did. Runs only when `send` fails. */
	rollback: () => void;
	send: () => Promise<unknown>;
	notify: BriefNotifier;
	/** Said on success; nothing is said when it is left out. */
	success?: string;
	/** The headline for a failure, given the error. */
	failure: (error: unknown) => string;
}

/**
 * The one action path. True when the server took it; false after a failure
 * has been rolled back and reported — callers never have to catch.
 */
export async function optimistic({
	apply,
	rollback,
	send,
	notify,
	success,
	failure
}: OptimisticOptions): Promise<boolean> {
	apply();
	try {
		await send();
		if (success) notify.success(success);
		return true;
	} catch (error) {
		rollback();
		const message = failure(error);
		const description = friendlyLoadError(error, '');
		notify.error(message, description && description !== message ? description : undefined);
		return false;
	}
}

/** A 409 has its own sentence; everything else is "try again". */
export function commitmentFailure(error: unknown): string {
	return isConflict(error) ? COMMITMENT_DUPLICATE : COMMITMENT_FAILED;
}
