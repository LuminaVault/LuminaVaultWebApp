import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from './client';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function sse(data: string): Uint8Array {
	return encoder.encode(`data: ${data}\n\n`);
}

function makeStreamFetch() {
	let streamController!: ReadableStreamDefaultController<Uint8Array>;
	let requestSignal: AbortSignal | null = null;

	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			streamController = controller;
		}
	});

	const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
		requestSignal = init?.signal ?? null;
		requestSignal?.addEventListener('abort', () => {
			streamController.error(new DOMException('Aborted', 'AbortError'));
		});
		return new Response(stream, { status: 200 });
	}) as unknown as typeof fetch;

	return {
		fetchImpl,
		get controller() {
			return streamController;
		},
		get signal() {
			return requestSignal;
		}
	};
}

async function flushMicrotasks(): Promise<void> {
	await Promise.resolve();
	await Promise.resolve();
}

describe('ApiClient.requestStream', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('resets the idle timeout when SSE body chunks arrive', async () => {
		vi.useFakeTimers();
		const stream = makeStreamFetch();
		const events: string[] = [];
		const client = new ApiClient({
			baseUrl: 'https://api.example.test',
			fetchImpl: stream.fetchImpl
		});

		const outcome = client
			.requestStream('/events', {
				timeoutMs: 100,
				onEvent(data) {
					events.push(decoder.decode(data));
				}
			})
			.then(
				() => 'resolved' as const,
				(error: unknown) => ({ error })
			);

		await flushMicrotasks();
		await vi.advanceTimersByTimeAsync(90);
		stream.controller.enqueue(sse('{"type":"token","payload":"a"}'));
		await flushMicrotasks();

		await vi.advanceTimersByTimeAsync(90);
		expect(await Promise.race([outcome, Promise.resolve('pending' as const)])).toBe('pending');

		stream.controller.enqueue(sse('{"type":"done"}'));
		stream.controller.close();

		await expect(outcome).resolves.toBe('resolved');
		expect(events).toEqual(['{"type":"token","payload":"a"}', '{"type":"done"}']);
	});

	it('preserves caller abort behavior for linked SSE requests', async () => {
		const stream = makeStreamFetch();
		const callerAbort = new AbortController();
		const client = new ApiClient({
			baseUrl: 'https://api.example.test',
			fetchImpl: stream.fetchImpl
		});

		const promise = client.requestStream('/events', {
			timeoutMs: 1_000,
			signal: callerAbort.signal
		});

		await flushMicrotasks();
		callerAbort.abort();

		await expect(promise).rejects.toMatchObject({ kind: 'networkFailure' });
		expect(stream.signal?.aborted).toBe(true);
	});
});

describe('ApiClient.requestText', () => {
	it('returns raw response text without JSON decoding', async () => {
		const fetchImpl = vi.fn(
			async () => new Response('# Today\n\nRaw markdown', { status: 200 })
		) as unknown as typeof fetch;
		const client = new ApiClient({
			baseUrl: 'https://api.example.test',
			fetchImpl
		});

		await expect(client.requestText('/v1/vault/files/notes/today.md')).resolves.toBe(
			'# Today\n\nRaw markdown'
		);
		expect(fetchImpl).toHaveBeenCalledOnce();
	});
});

describe('ApiClient.requestBlob', () => {
	it('returns the raw response body as a blob without JSON decoding', async () => {
		const fetchImpl = vi.fn(
			async () => new Response(new Blob(['PK'], { type: 'application/zip' }), { status: 200 })
		) as unknown as typeof fetch;
		const client = new ApiClient({
			baseUrl: 'https://api.example.test',
			fetchImpl
		});

		const blob = await client.requestBlob('/v1/vault/export');
		expect(blob.type).toBe('application/zip');
		await expect(blob.text()).resolves.toBe('PK');
		expect(fetchImpl).toHaveBeenCalledOnce();
	});
});

function makeCapturingFetch(captured: { init?: RequestInit }): typeof fetch {
	return async (_input: RequestInfo | URL, init?: RequestInit) => {
		captured.init = init;
		return new Response('{}', { status: 200 });
	};
}

describe('ApiClient request body encoding', () => {
	it('snake-cases request bodies when hvJson is requested', async () => {
		const captured: { init?: RequestInit } = {};
		const client = new ApiClient({
			baseUrl: 'https://api.example.test',
			fetchImpl: makeCapturingFetch(captured)
		});

		await client.request('/v1/example', {
			method: 'PUT',
			bodyEncoding: 'hvJson',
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

describe('ApiClient default body encoding', () => {
	it('sends camelCase keys as written, which is what the Go decoder matches', async () => {
		const captured: { init?: RequestInit } = {};
		const client = new ApiClient({
			baseUrl: 'https://api.example.test',
			fetchImpl: makeCapturingFetch(captured)
		});

		await client.request('/v1/me/preferences/llm', {
			method: 'PUT',
			body: { primaryProvider: 'openai', primaryModel: 'gpt', fallbackChain: [{ spaceID: 'x' }] }
		});

		expect(captured.init?.body).toBe(
			'{"primaryProvider":"openai","primaryModel":"gpt","fallbackChain":[{"spaceID":"x"}]}'
		);
	});
});

describe('ApiClient X-Vault-ID', () => {
	function vaultHeader(captured: { init?: RequestInit }): string | null {
		return new Headers(captured.init?.headers).get('X-Vault-ID');
	}

	it('sends the active vault by default', async () => {
		const captured: { init?: RequestInit } = {};
		const client = new ApiClient({
			baseUrl: 'https://api.example.test',
			fetchImpl: makeCapturingFetch(captured),
			vaultProvider: () => 'ACTIVE'
		});
		await client.request('/v1/memory/M1');
		expect(vaultHeader(captured)).toBe('ACTIVE');
	});

	it('lets a request name its own vault', async () => {
		const captured: { init?: RequestInit } = {};
		const client = new ApiClient({
			baseUrl: 'https://api.example.test',
			fetchImpl: makeCapturingFetch(captured),
			vaultProvider: () => 'ACTIVE'
		});
		await client.request('/v1/memory/M1', { headers: { 'X-Vault-ID': 'OTHER' } });
		expect(vaultHeader(captured)).toBe('OTHER');
	});
});

describe('ApiClient.request responseKeys', () => {
	it('camelCases by default and keeps keys as sent with asIs', async () => {
		const payload = JSON.stringify({ files: [{ properties: { date_created: '2026-11-18' } }] });
		const fetchImpl = vi.fn(
			async () => new Response(payload, { status: 200 })
		) as unknown as typeof fetch;
		const client = new ApiClient({ baseUrl: 'https://api.example.test', fetchImpl });

		await expect(client.request('/v1/vault/files')).resolves.toEqual({
			files: [{ properties: { dateCreated: '2026-11-18' } }]
		});
		await expect(client.request('/v1/vault/files', { responseKeys: 'asIs' })).resolves.toEqual({
			files: [{ properties: { date_created: '2026-11-18' } }]
		});
	});
});
