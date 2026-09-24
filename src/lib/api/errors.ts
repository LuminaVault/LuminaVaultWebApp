import { structuredErrorMessage } from '#lib/api/structured-error.js';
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
		typeof value === 'object' &&
		value !== null &&
		'kind' in value &&
		typeof (value as APIError).kind === 'string'
	);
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
			return "You've hit today's limit. Try again later.";
	}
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
