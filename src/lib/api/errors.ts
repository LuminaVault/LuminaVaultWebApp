import { serverReason, structuredErrorMessage } from '#lib/api/structured-error.js';
import type { components } from '#lib/types/generated/api.js';

/**
 * Sourced from the generated spec rather than restated here.
 *
 * The hand-written union this replaces was `'free' | 'pro' | 'team' |
 * 'enterprise'` — it shared exactly one member with the server's enum and
 * named two tiers that have never existed. It went unnoticed because the
 * server never actually sent `requiredTier`; now that it does, a literal copy
 * would have rendered "This feature requires the Team plan."
 */
export type UserTier = components['schemas']['MeBillingResponse']['tier'];

export type APIError =
	| { kind: 'invalidURL' }
	| { kind: 'encodingFailed'; cause: unknown }
	| { kind: 'networkFailure'; cause: unknown }
	| { kind: 'httpError'; statusCode: number; data: Uint8Array }
	| { kind: 'decodingFailed'; cause: unknown }
	| { kind: 'unauthorized' }
	| { kind: 'paymentRequired'; paywallId: string | null; requiredTier: UserTier | null }
	| { kind: 'rateLimited'; retryAfter: number | null };

export interface PaymentRequiredBody {
	paywallId?: string | null;
	requiredTier?: UserTier | null;
}

export function isAPIError(value: unknown): value is APIError {
	return (
		typeof value === 'object' && value !== null && 'kind' in value && typeof value.kind === 'string'
	);
}

/**
 * A bare 429 is nearly always a per-minute limit, so it must not say that the
 * day is over. Only a wait longer than an hour is a daily one.
 */
function rateLimitMessage(retryAfter: number | null): string {
	if (retryAfter !== null && retryAfter > 3600) {
		return "You've hit today's limit. Try again later.";
	}
	const wait = retryAfter !== null && retryAfter > 0 ? retryAfter : 60;
	if (wait > 90) return `Too many requests. Try again in ${Math.ceil(wait / 60)} minutes.`;
	if (wait >= 60) return 'Too many requests. Try again in a minute.';
	const seconds = Math.ceil(wait);
	return `Too many requests. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`;
}

export function apiErrorMessage(error: APIError): string {
	switch (error.kind) {
		case 'invalidURL':
			return 'Invalid server URL.';
		case 'encodingFailed':
			return 'Failed to encode request.';
		case 'networkFailure':
			return error.cause instanceof Error ? error.cause.message : 'Network request failed.';
		case 'httpError':
			return structuredErrorMessage(error.data, error.statusCode);
		case 'decodingFailed':
			return 'Unexpected server response.';
		case 'unauthorized':
			return 'Session expired. Please sign in again.';
		case 'paymentRequired':
			if (error.requiredTier) {
				const label = error.requiredTier.charAt(0).toUpperCase() + error.requiredTier.slice(1);
				return `This feature requires the ${label} plan.`;
			}
			return 'This feature requires an upgraded plan.';
		case 'rateLimited':
			return rateLimitMessage(error.retryAfter);
	}
}

/**
 * What to tell the user about a failure: the server's own words when it gave
 * any. The client throws an `APIError`, which is a plain object and not an
 * `Error`, so checking `instanceof Error` alone always ends at the fallback.
 */
export function errorReason(error: unknown, fallback: string): string {
	if (isAPIError(error)) {
		return (error.kind === 'httpError' && serverReason(error.data)) || apiErrorMessage(error);
	}
	return error instanceof Error && error.message ? error.message : fallback;
}

export const APIError = {
	invalidURL: (): APIError => ({ kind: 'invalidURL' }),
	encodingFailed: (cause: unknown): APIError => ({ kind: 'encodingFailed', cause }),
	networkFailure: (cause: unknown): APIError => ({ kind: 'networkFailure', cause }),
	httpError: (statusCode: number, data: Uint8Array): APIError => ({
		kind: 'httpError',
		statusCode,
		data
	}),
	decodingFailed: (cause: unknown): APIError => ({ kind: 'decodingFailed', cause }),
	unauthorized: (): APIError => ({ kind: 'unauthorized' }),
	paymentRequired: (paywallId: string | null, requiredTier: UserTier | null): APIError => ({
		kind: 'paymentRequired',
		paywallId,
		requiredTier
	}),
	rateLimited: (retryAfter: number | null): APIError => ({ kind: 'rateLimited', retryAfter })
} as const;
