import { describe, expect, it } from 'vitest';
import { parseStructuredAPIError, structuredErrorMessage } from '$lib/api/structured-error';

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
