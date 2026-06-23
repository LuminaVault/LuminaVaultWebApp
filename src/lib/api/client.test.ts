import { describe, expect, it } from 'vitest';
import { ApiClient } from './client';

function makeCapturingFetch(captured: { init?: RequestInit }): typeof fetch {
	return (async (_input: RequestInfo | URL, init?: RequestInit) => {
		captured.init = init;
		return new Response('{}', { status: 200 });
	}) as typeof fetch;
}

describe('ApiClient request body encoding', () => {
	it('snake-cases request bodies by default', async () => {
		const captured: { init?: RequestInit } = {};
		const client = new ApiClient({
			baseUrl: 'https://api.example.test',
			fetchImpl: makeCapturingFetch(captured)
		});

		await client.request('/v1/example', {
			method: 'PUT',
			body: { baseUrl: 'https://hermes.example.test', authHeader: 'Bearer token' }
		});

		expect(captured.init?.body).toBe(
			'{"base_url":"https://hermes.example.test","auth_header":"Bearer token"}'
		);
	});

	it('preserves camelCase when raw JSON encoding is requested', async () => {
		const captured: { init?: RequestInit } = {};
		const client = new ApiClient({
			baseUrl: 'https://api.example.test',
			fetchImpl: makeCapturingFetch(captured)
		});

		await client.request('/v1/settings/hermes', {
			method: 'PUT',
			bodyEncoding: 'json',
			body: { baseUrl: 'https://hermes.example.test', authHeader: 'Bearer token' }
		});

		expect(captured.init?.body).toBe(
			'{"baseUrl":"https://hermes.example.test","authHeader":"Bearer token"}'
		);
	});
});
