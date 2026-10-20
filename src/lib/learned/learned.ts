/**
 * "What I learned this week": what Lumina picked up about the person since
 * last week, waiting for a yes or a no.
 *
 * Two kinds of thing, answered through two existing endpoints — there is no
 * answer route on the digest itself:
 *
 * - a proposed SOUL.md change ("About you"): `POST
 *   /v1/me/improvement/changes/{id}/approve|reject`, the same call the
 *   self-improvement reviews page makes;
 * - a new preference or decision memory: `PATCH /v1/memory/{id}` with
 *   `{ reviewState: 'approved' | 'rejected' }`, the same call the
 *   `/memories` detail pane makes.
 *
 * Every answer is optimistic: the item leaves at the click, the request
 * follows, and a refusal puts it back where it was and says so. iOS opens
 * the same digest from the Sunday push (`luminavault://learned`); the web
 * equivalent is `/today?learned=1`.
 */

import type { ApiClient } from '#lib/api/client.js';
import { friendlyLoadError } from '#lib/dashboard/format.js';
import { parityEndpoints } from '#lib/parity/endpoints.js';
import type { components } from '#lib/types/generated/api.js';

export type LearnedDigest = components['schemas']['LearnedDigestResponse'];
export type LearnedSoulChange = components['schemas']['LearnedSoulChangeDTO'];
export type LearnedMemory = components['schemas']['LearnedMemoryDTO'];

export type LearnedDecision = 'keep' | 'forget';

/** What the requests need: one method of `ApiClient`, so tests can stub it. */
export type LearnedApi = Pick<ApiClient, 'request'>;

/** Where the outcome is said. `svelte-sonner` in the app; a spy in tests. */
export interface LearnedNotifier {
	success(message: string): void;
	error(message: string, description?: string): void;
}

/** The deep link's query flag: `/today?learned=1`. */
export const LEARNED_PARAM = 'learned';
/** The section's element id on `/today`, so `/today#learned` works too. */
export const LEARNED_ANCHOR = 'learned';

export const LEARNED_EMPTY = "Nothing new to confirm — I'll check again next week.";
export const LEARNED_FAILED = "Couldn't save that — try again.";

export function decisionToast(decision: LearnedDecision): string {
	return decision === 'keep' ? 'Kept' : 'Forgotten';
}

/** How many things are waiting, across both groups. */
export function learnedCount(
	digest: Pick<LearnedDigest, 'soulChanges' | 'memories'> | null | undefined
): number {
	if (!digest) return 0;
	return (digest.soulChanges?.length ?? 0) + (digest.memories?.length ?? 0);
}

/** "Oct 13 – Oct 20": the window the digest covers, as calendar dates. */
export function formatLearnedRange(since: string, until: string, locale?: string): string {
	const from = new Date(since);
	const to = new Date(until);
	if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return '';
	const format = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });
	return `${format.format(from)} – ${format.format(to)}`;
}

/** "Oct 14". */
export function formatLearnedDate(iso: string, locale?: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '';
	return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(date);
}

/** The raw memory kind as a badge: `preference` → "Preference". */
export function kindLabel(kind: string): string {
	if (!kind) return 'Memory';
	return kind.charAt(0).toUpperCase() + kind.slice(1);
}

export function decideSoulChange(
	api: LearnedApi,
	id: string,
	decision: LearnedDecision
): Promise<unknown> {
	return api.request(
		parityEndpoints.improvement.decideChange(id, decision === 'keep' ? 'approve' : 'reject'),
		{ method: 'POST' }
	);
}

export function decideMemory(
	api: LearnedApi,
	id: string,
	decision: LearnedDecision
): Promise<unknown> {
	return api.request(parityEndpoints.memories.detail(id), {
		method: 'PATCH',
		body: { reviewState: decision === 'keep' ? 'approved' : 'rejected' }
	});
}

export interface OptimisticDecisionOptions {
	decision: LearnedDecision;
	/** Show the answer now, before the server has it. */
	apply: () => void;
	/** Undo exactly what `apply` did. Runs only when `send` fails. */
	rollback: () => void;
	send: () => Promise<unknown>;
	notify: LearnedNotifier;
}

/**
 * The one answer path. True when the server took it; false after a failure
 * has been rolled back and reported — callers never have to catch.
 */
export async function optimisticDecision({
	decision,
	apply,
	rollback,
	send,
	notify
}: OptimisticDecisionOptions): Promise<boolean> {
	apply();
	try {
		await send();
		notify.success(decisionToast(decision));
		return true;
	} catch (error) {
		rollback();
		notify.error(LEARNED_FAILED, friendlyLoadError(error, ''));
		return false;
	}
}

/**
 * Removes the item with `id` from `items` and returns the list plus a
 * function that puts it back where it was. The restore is idempotent and
 * clamps the index, so it is still right when other items left the list in
 * the meantime.
 */
export function withoutId<T extends { id: string }>(
	items: readonly T[],
	id: string
): { next: T[]; restore: (current: readonly T[]) => T[] } {
	const index = items.findIndex((item) => item.id === id);
	const removed = items[index];
	const next = items.filter((item) => item.id !== id);
	return {
		next,
		restore(current) {
			if (!removed || current.some((item) => item.id === id)) return [...current];
			const back = [...current];
			back.splice(Math.min(index, back.length), 0, removed);
			return back;
		}
	};
}
