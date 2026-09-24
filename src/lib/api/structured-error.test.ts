import { describe, expect, it } from 'vitest';
import { parseStructuredAPIError, structuredErrorMessage } from '#lib/api/structured-error.js';

describe('parseStructuredAPIError', () => {
	it('reads nested error envelope', () => {
		const body = new TextEncoder().encode(
			JSON.stringify({
				error: {
					code: 'byok_keys_required',
					message: 'Add an LLM API key in Settings.',
					cta: ['add_key', 'switch_to_managed']
				}
			})
		);
		const parsed = parseStructuredAPIError(body);
		expect(parsed?.code).toBe('byok_keys_required');
		expect(parsed?.message).toContain('Add an LLM API key');
		expect(parsed?.cta).toEqual(['add_key', 'switch_to_managed']);
	});

	/// The exact envelope `FreeLaneExhaustedError` sends when a free user's
	/// daily allowance is spent. `upgrade` used to be filtered out of `cta`
	/// because the union did not know the token, so the one CTA that names the
	/// way out never reached the UI.
	it('keeps the upgrade CTA and the reset time from a free-lane 429', () => {
		const body = new TextEncoder().encode(
			JSON.stringify({
				error: {
					code: 'free_lane_exhausted',
					message: "You've used today's free messages.",
					cta: ['upgrade', 'add_key'],
					retryAfterSeconds: 7200
				}
			})
		);
		const parsed = parseStructuredAPIError(body);
		expect(parsed?.code).toBe('free_lane_exhausted');
		expect(parsed?.cta).toEqual(['upgrade', 'add_key']);
		expect(parsed?.retryAfterSeconds).toBe(7200);
	});

	it('drops CTA tokens it does not understand', () => {
		const body = new TextEncoder().encode(
			JSON.stringify({
				error: { code: 'x', message: 'y', cta: ['add_key', 'teleport'] }
			})
		);
		expect(parseStructuredAPIError(body)?.cta).toEqual(['add_key']);
	});

	it('leaves retryAfterSeconds null when the envelope omits it', () => {
		const body = new TextEncoder().encode(
			JSON.stringify({ error: { code: 'byok_keys_required', message: 'Need a key.' } })
		);
		expect(parseStructuredAPIError(body)?.retryAfterSeconds).toBeNull();
	});

	it('falls back to top-level message', () => {
		const body = new TextEncoder().encode(JSON.stringify({ message: 'router_profile_not_found' }));
		const parsed = parseStructuredAPIError(body);
		expect(parsed?.message).toBe('router_profile_not_found');
	});

	it('formats http errors with structured message', () => {
		const body = new TextEncoder().encode(
			JSON.stringify({ error: { code: 'byok_keys_required', message: 'Need a key.' } })
		);
		expect(structuredErrorMessage(body, 403)).toBe('Need a key.');
		expect(structuredErrorMessage(new Uint8Array(), 502)).toBe('Server error (502).');
	});
});
