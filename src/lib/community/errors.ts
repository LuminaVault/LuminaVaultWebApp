// The Community endpoints report failures as a bare machine code in the error
// message — Hummingbird's `HTTPError(.conflict, message: "handle_taken")`,
// which arrives as `{"error":{"message":"handle_taken"}}`. That shape has no
// `code`, so the app-wide `parseStructuredAPIError` passes over it and would
// render "Server error (409)". This file reads the code and turns it into copy.

import { apiErrorMessage, isAPIError } from '#lib/api/errors.js';

/** The machine code the server sent, e.g. `handle_taken` or `moderation_rejected:hate`. */
export function communityErrorCode(error: unknown): string | null {
	if (!isAPIError(error)) return null;
	// The shared client discards a 429 body unless it carries a structured
	// `{error:{code,message}}`, so the daily cap surfaces as a plain rate limit.
	if (error.kind === 'rateLimited') return 'daily_limit_reached';
	if (error.kind !== 'httpError' || error.data.length === 0) return null;
	try {
		const body = JSON.parse(new TextDecoder().decode(error.data)) as {
			error?: { code?: unknown; message?: unknown; reason?: unknown };
			message?: unknown;
			reason?: unknown;
		};
		const candidates = [
			body.error?.message,
			body.error?.reason,
			body.error?.code,
			body.reason,
			body.message
		];
		for (const value of candidates) {
			if (typeof value === 'string' && /^[a-z_]+(:[a-z_-]+)?$/.test(value)) return value;
		}
		return null;
	} catch {
		return null;
	}
}

export const GUIDELINES_REJECTION =
	'This post goes against the Community Guidelines, so it was not published.';

const MESSAGES: Record<string, string> = {
	handle_taken: 'That handle is already taken. Try another one.',
	invalid_handle:
		'Handles are 3–20 lowercase letters, digits or underscores, and cannot be a reserved name or your account username.',
	invalid_display_name: 'Display names are 1–40 characters.',
	terms_required: 'Please accept the Community Guidelines to continue.',
	community_profile_required: 'Set up your community profile before posting.',
	posting_suspended: 'Your posting is suspended for now. You can still read the board.',
	daily_limit_reached: "You've reached today's posting limit. Try again tomorrow.",
	community_posting_disabled: 'Posting is paused on the Community board right now.',
	community_disabled: 'The Community board is not available right now.',
	invalid_title: 'Titles are 3–120 characters.',
	invalid_body: 'Posts are 1–4,000 characters.',
	post_not_found: 'That post is no longer available.',
	cannot_report_own_post: 'You cannot report your own post.',
	cannot_block_self: 'You cannot block yourself.',
	profile_not_found: 'That member no longer exists.',
	admin_required: 'Moderator access is required.',
	invalid_cursor: 'The list changed. Refresh to load it again.'
};

/** Friendly copy for any Community failure, falling back to the app-wide mapping. */
export function communityErrorMessage(error: unknown, fallback = 'Something went wrong.'): string {
	const code = communityErrorCode(error);
	if (code?.startsWith('moderation_rejected')) return GUIDELINES_REJECTION;
	if (code && MESSAGES[code]) return MESSAGES[code];
	if (isAPIError(error)) {
		if (error.kind === 'httpError' && code === null) return fallback;
		return apiErrorMessage(error);
	}
	return fallback;
}

/** True for the 403s that mean "finish profile setup first". */
export function needsProfileSetup(error: unknown): boolean {
	const code = communityErrorCode(error);
	return code === 'community_profile_required' || code === 'terms_required';
}
