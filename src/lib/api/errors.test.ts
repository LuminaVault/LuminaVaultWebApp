import { describe, expect, it } from 'vitest';
import { APIError, errorReason } from '#lib/api/errors.js';

const body = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

describe('errorReason', () => {
	it("uses the server's own words", () => {
		const error = APIError.httpError(413, body({ error: { message: 'storage quota exceeded' } }));
		expect(errorReason(error, 'Could not start.')).toBe('storage quota exceeded');
	});

	it('names the status when the server gave no reason', () => {
		expect(errorReason(APIError.httpError(502, new Uint8Array()), 'Could not start.')).toBe(
			'Server error (502).'
		);
	});

	it('reads an ordinary Error, and falls back for anything else', () => {
		expect(errorReason(new Error('offline'), 'Could not start.')).toBe('offline');
		expect(errorReason(new Error(''), 'Could not start.')).toBe('Could not start.');
		expect(errorReason('nope', 'Could not start.')).toBe('Could not start.');
	});
});
