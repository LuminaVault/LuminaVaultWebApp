import { decodeHvJson } from '#lib/api/json-keys.js';
import { isAPIError } from '#lib/api/errors.js';
import { parseStructuredAPIError } from '#lib/api/structured-error.js';

export function readHttpErrorMessage(error: unknown): string | null {
	if (!isAPIError(error) || error.kind !== 'httpError') return null;
	const structured = parseStructuredAPIError(error.data);
	if (structured) return structured.message;
	if (error.data.length === 0) return null;
	try {
		// Hummingbird's bare `HTTPError` serialises as `{"error":{"message":…}}`
		// with no `code`, which `parseStructuredAPIError` deliberately rejects.
		// Read the nested message so those errors aren't flattened into a
		// generic "Server error (502)".
		const body = decodeHvJson<{ message?: string; error?: { message?: string } }>(
			new TextDecoder().decode(error.data)
		);
		return body.message ?? body.error?.message ?? null;
	} catch {
		return null;
	}
}

export function formatSettingsError(error: unknown, fallback = 'Something went wrong.'): string {
	return readHttpErrorMessage(error) ?? (error instanceof Error ? error.message : fallback);
}
