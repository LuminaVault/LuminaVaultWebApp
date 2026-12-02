/**
 * `upgrade` is emitted by the server's `FreeLaneExhaustedError` alongside
 * `add_key` — the two real ways out when a free user's daily allowance is
 * spent. It was missing here, so even once the 429 body survived the
 * transport it was filtered out of the CTA list and the user was told to
 * "try again later" with no route forward.
 */
export type StructuredAPIErrorCta = 'add_key' | 'switch_to_managed' | 'upgrade';

export interface StructuredAPIError {
	code: string;
	message: string;
	cta: StructuredAPIErrorCta[];
	/** Seconds until the allowance resets. Only `free_lane_exhausted` sends it. */
	retryAfterSeconds: number | null;
}

export function parseStructuredAPIError(data: Uint8Array): StructuredAPIError | null {
	if (data.length === 0) return null;
	try {
		const body = JSON.parse(new TextDecoder().decode(data)) as {
			error?: {
				code?: string;
				message?: string;
				cta?: string[];
				retryAfterSeconds?: number;
			};
			message?: string;
		};
		if (body.error?.code && body.error.message) {
			const cta = (body.error.cta ?? []).filter(
				(token): token is StructuredAPIErrorCta =>
					token === 'add_key' || token === 'switch_to_managed' || token === 'upgrade'
			);
			const retryAfterSeconds =
				typeof body.error.retryAfterSeconds === 'number' ? body.error.retryAfterSeconds : null;
			return { code: body.error.code, message: body.error.message, cta, retryAfterSeconds };
		}
		if (typeof body.message === 'string' && body.message.length > 0) {
			return { code: 'unknown', message: body.message, cta: [], retryAfterSeconds: null };
		}
		return null;
	} catch {
		return null;
	}
}

export function structuredErrorMessage(data: Uint8Array, statusCode: number): string {
	return parseStructuredAPIError(data)?.message ?? `Server error (${statusCode}).`;
}

/** The Go server's `{"error":{"message"}}` (no `code`, so the shared parser skips it). */
export function serverReason(data: Uint8Array): string | null {
	let body: unknown;
	try {
		body = JSON.parse(new TextDecoder().decode(data));
	} catch {
		return null;
	}
	if (typeof body !== 'object' || body === null) return null;
	const nested = 'error' in body ? body.error : undefined;
	const message =
		typeof nested === 'object' && nested !== null && 'message' in nested
			? nested.message
			: 'message' in body
				? body.message
				: undefined;
	return typeof message === 'string' && message ? message : null;
}
