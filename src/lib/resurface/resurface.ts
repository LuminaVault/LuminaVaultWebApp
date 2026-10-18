/**
 * Resurfacing: a few memories worth another look, and the four answers a
 * person can give to one of them.
 *
 * Shared by the Home card, the "To revisit" section on `/today` and the
 * small control in the `/memories` detail pane, so all three send the same
 * request, say the same thing afterwards, and undo themselves the same way
 * when the request fails.
 *
 * Every surface is optimistic: the choice shows (or the item leaves) at the
 * click, the request follows, and a failure puts things back and says so.
 * A review never edits or removes the memory itself — `never` only mutes it
 * for resurfacing — so being optimistic here costs nothing worse than a
 * corrected screen.
 */

import { toast } from 'svelte-sonner';
import type { ApiClient } from '#lib/api/client.js';
import { friendlyLoadError } from '#lib/dashboard/format.js';
import { parityEndpoints } from '#lib/parity/endpoints.js';
import type { components } from '#lib/types/generated/api.js';

export type ResurfaceItem = components['schemas']['ResurfaceItemDTO'];
export type ResurfaceResponse = components['schemas']['ResurfaceResponse'];
export type ReviewAction = components['schemas']['MemoryReviewAction'];
export type MemoryReviewResponse = components['schemas']['MemoryReviewResponse'];

/** What the request needs: one method of `ApiClient`, so tests can stub it. */
export type ReviewApi = Pick<ApiClient, 'request'>;

/** Where the outcome is said. `svelte-sonner` in the app; a spy in tests. */
export interface ReviewNotifier {
	success(message: string): void;
	error(message: string, description?: string): void;
}

export const toastNotifier: ReviewNotifier = {
	success: (message) => void toast.success(message),
	error: (message, description) => void toast.error(message, description ? { description } : {})
};

/**
 * The buttons, in the order every surface shows them. `hint` is the
 * accessible description (and tooltip): the labels are one word each, and a
 * screen-reader user should not have to guess what "Soon" means.
 */
export const REVIEW_ACTIONS: readonly { action: ReviewAction; label: string; hint: string }[] = [
	{ action: 'kept', label: 'Keep', hint: 'Keep it, with no reminder' },
	{ action: 'soon', label: 'Soon', hint: 'See it again in 3 days' },
	{ action: 'later', label: 'Later', hint: 'See it again in about a month' },
	{ action: 'never', label: 'Never', hint: "Don't show it again" }
];

/** The confirmation each choice gets — the server's schedule, in words. */
export function reviewToast(action: ReviewAction): string {
	switch (action) {
		case 'soon':
			return 'See it again in 3 days';
		case 'later':
			return 'See it again in about a month';
		case 'never':
			return "Won't show this again";
		default:
			return 'Kept';
	}
}

export const REVIEW_FAILED = "Couldn't save that — try again.";

/**
 * The server's answer as one line for a detail view: when the memory comes
 * back, that it never will, or that it is simply kept.
 */
export function describeSchedule(
	response: Pick<MemoryReviewResponse, 'nextReviewAt' | 'resurfaceMuted'>,
	locale?: string
): string {
	if (response.resurfaceMuted) return "Won't show this again";
	if (response.nextReviewAt) {
		const when = new Date(response.nextReviewAt);
		if (!Number.isNaN(when.getTime()))
			return `Comes back ${when.toLocaleDateString(locale, { month: 'short', day: 'numeric' })}`;
	}
	return 'Kept';
}

export function reviewMemory(
	api: ReviewApi,
	memoryId: string,
	action: ReviewAction
): Promise<MemoryReviewResponse> {
	return api.request<MemoryReviewResponse>(parityEndpoints.memories.review(memoryId), {
		method: 'POST',
		body: { action }
	});
}

export interface OptimisticReviewOptions {
	api: ReviewApi;
	memoryId: string;
	action: ReviewAction;
	/** Show the choice now, before the server has it. */
	apply: () => void;
	/** Undo exactly what `apply` did. Runs only when the request fails. */
	rollback: () => void;
	notify?: ReviewNotifier;
}

/**
 * The one review path. Returns the server's answer, or `null` after a
 * failure has been rolled back and reported — callers never have to catch.
 */
export async function optimisticReview({
	api,
	memoryId,
	action,
	apply,
	rollback,
	notify = toastNotifier
}: OptimisticReviewOptions): Promise<MemoryReviewResponse | null> {
	apply();
	try {
		const response = await reviewMemory(api, memoryId, action);
		notify.success(reviewToast(action));
		return response;
	} catch (error) {
		rollback();
		notify.error(REVIEW_FAILED, friendlyLoadError(error, ''));
		return null;
	}
}

/**
 * Removes `memoryId` from `items` and returns the list plus a function that
 * puts it back where it was. The restore is idempotent and clamps the index,
 * so it is still right when other items left the list in the meantime.
 */
export function withoutItem(
	items: readonly ResurfaceItem[],
	memoryId: string
): { next: ResurfaceItem[]; restore: (current: readonly ResurfaceItem[]) => ResurfaceItem[] } {
	const index = items.findIndex((item) => item.memoryId === memoryId);
	const removed = items[index];
	const next = items.filter((item) => item.memoryId !== memoryId);
	return {
		next,
		restore(current) {
			if (!removed || current.some((item) => item.memoryId === memoryId)) return [...current];
			const back = [...current];
			back.splice(Math.min(index, back.length), 0, removed);
			return back;
		}
	};
}
