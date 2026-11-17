/** Mirror iOS `JSONDecoder.hvDefault` / snake_case wire format. */

function toSnakeCase(key: string): string {
	return key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

function toCamelCase(key: string): string {
	return key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

export function snakeCaseKeys(value: unknown): unknown {
	if (value === null || value === undefined) return value;
	if (Array.isArray(value)) return value.map(snakeCaseKeys);
	if (typeof value === 'object') {
		return Object.fromEntries(
			Object.entries(value as Record<string, unknown>).map(([key, val]) => [
				toSnakeCase(key),
				snakeCaseKeys(val)
			])
		);
	}
	return value;
}

export function camelCaseKeys(value: unknown): unknown {
	if (value === null || value === undefined) return value;
	if (Array.isArray(value)) return value.map(camelCaseKeys);
	if (typeof value === 'object') {
		return Object.fromEntries(
			Object.entries(value as Record<string, unknown>).map(([key, val]) => [
				toCamelCase(key),
				camelCaseKeys(val)
			])
		);
	}
	return value;
}

// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the decode boundary: the caller names the wire type it expects
export function decodeHvJson<T>(text: string): T {
	return camelCaseKeys(JSON.parse(text)) as T;
}

/**
 * A stream frame's payload as text; `fallback` when the frame carries none.
 * A payload that is not a string is a server bug, and is shown as text
 * rather than dropped.
 */
export function payloadText(payload: unknown, fallback = ''): string {
	// oxlint-disable-next-line typescript/no-base-to-string -- see above: any payload is rendered, whatever its type
	return String(payload ?? fallback);
}

export function encodeHvJson(body: unknown): string {
	return JSON.stringify(snakeCaseKeys(body));
}
