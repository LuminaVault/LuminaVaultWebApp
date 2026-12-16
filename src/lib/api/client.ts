import { parseStructuredAPIError } from '#lib/api/structured-error.js';
import { PUBLIC_API_BASE_URL } from '$app/env/public';
import { APIError, type PaymentRequiredBody, isAPIError } from './errors';
import { decodeHvJson, encodeHvJson } from './json-keys';
import { TokenRefreshCoordinator } from './refresh-coordinator';
import { DEFAULT_SSE_TIMEOUT_MS, SSEFrameParser, type SSEOutcome } from './sse';

export type TokenProvider = () => string | null | Promise<string | null>;
export type VaultProvider = () => string | null | Promise<string | null>;
export type RefreshHandler = () => Promise<string>;
export type AuthFailureHandler = () => void | Promise<void>;
export type PaymentRequiredHandler = (
	paywallId: string | null,
	requiredTier: PaymentRequiredBody['requiredTier'] | null
) => void | Promise<void>;

export interface RequestOptions {
	method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
	body?: unknown;
	rawBody?: BodyInit;
	/**
	 * How `body` is serialised. Defaults to `'json'`: keys go out exactly as
	 * written. The Go server's decoder (`wire.Bind`) matches keys exactly and
	 * its request structs are camelCase, so snake-casing a body turns required
	 * fields into 400 "Coding key … not found" and optional ones into silent
	 * no-ops. `'hvJson'` snake_cases every key, for the few routes whose
	 * structs are tagged snake_case.
	 */
	bodyEncoding?: 'hvJson' | 'json';
	/**
	 * How response keys are read. Defaults to `'camelCase'` (iOS's
	 * `hvDefault`). `'asIs'` keeps them exactly as sent, for payloads that
	 * carry user-chosen keys, such as a note's properties (`date_created`
	 * must not come back as `dateCreated`).
	 */
	responseKeys?: 'camelCase' | 'asIs';
	requiresAuth?: boolean;
	skipsAuthRefresh?: boolean;
	idempotencyKey?: string;
	headers?: Record<string, string>;
	/**
	 * `'include'` sends the API host's own cookies. Only the consent page for
	 * connecting an app needs it: the session itself is a bearer token.
	 */
	credentials?: RequestCredentials;
	signal?: AbortSignal;
}

export interface ApiClientOptions {
	baseUrl?: string;
	tokenProvider?: TokenProvider;
	vaultProvider?: VaultProvider;
	refreshHandler?: RefreshHandler;
	onAuthFailure?: AuthFailureHandler;
	onPaymentRequired?: PaymentRequiredHandler;
	refreshCoordinator?: TokenRefreshCoordinator;
	fetchImpl?: typeof fetch;
}

export interface StreamRequestOptions extends RequestOptions {
	onEvent?: (data: Uint8Array) => void | Promise<void>;
	onDone?: () => void | Promise<void>;
	timeoutMs?: number;
}

export class ApiClient {
	private readonly baseUrl: string;
	private readonly tokenProvider: TokenProvider;
	private readonly vaultProvider: VaultProvider;
	private readonly refreshHandler?: RefreshHandler;
	private readonly onAuthFailure?: AuthFailureHandler;
	private readonly onPaymentRequired?: PaymentRequiredHandler;
	private readonly refreshCoordinator?: TokenRefreshCoordinator;
	private readonly fetchImpl: typeof fetch;

	constructor(options: ApiClientOptions = {}) {
		this.baseUrl = (options.baseUrl ?? PUBLIC_API_BASE_URL).replace(/\/$/, '');
		this.tokenProvider = options.tokenProvider ?? (() => null);
		this.vaultProvider = options.vaultProvider ?? (() => null);
		this.refreshHandler = options.refreshHandler;
		this.onAuthFailure = options.onAuthFailure;
		this.onPaymentRequired = options.onPaymentRequired;

		this.refreshCoordinator =
			options.refreshHandler != null
				? (options.refreshCoordinator ?? new TokenRefreshCoordinator())
				: undefined;
		this.fetchImpl = options.fetchImpl ?? fetch;
	}

	async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
		try {
			return await this.requestOnce<T>(path, options);
		} catch (error) {
			if (
				isAPIError(error) &&
				error.kind === 'unauthorized' &&
				this.shouldRetryAfterRefresh(options)
			) {
				await this.performRefreshOrSignOut();
				return this.requestOnce<T>(path, options);
			}
			throw error;
		}
	}

	async requestText(path: string, options: RequestOptions = {}): Promise<string> {
		try {
			return await this.requestTextOnce(path, options);
		} catch (error) {
			if (
				isAPIError(error) &&
				error.kind === 'unauthorized' &&
				this.shouldRetryAfterRefresh(options)
			) {
				await this.performRefreshOrSignOut();
				return this.requestTextOnce(path, options);
			}
			throw error;
		}
	}

	/**
	 * For endpoints that answer with bytes rather than JSON — today only
	 * `GET /v1/vault/export`, which streams a ZIP. Shares `send`, so it gets
	 * the same bearer header, 401→refresh retry and error mapping.
	 */
	async requestBlob(path: string, options: RequestOptions = {}): Promise<Blob> {
		try {
			return await this.requestBlobOnce(path, options);
		} catch (error) {
			if (
				isAPIError(error) &&
				error.kind === 'unauthorized' &&
				this.shouldRetryAfterRefresh(options)
			) {
				await this.performRefreshOrSignOut();
				return this.requestBlobOnce(path, options);
			}
			throw error;
		}
	}

	async requestStream(path: string, options: StreamRequestOptions = {}): Promise<void> {
		let didRefresh = false;

		while (true) {
			try {
				await this.requestStreamOnce(path, options);
				return;
			} catch (error) {
				if (
					!didRefresh &&
					isAPIError(error) &&
					error.kind === 'unauthorized' &&
					options.requiresAuth !== false &&
					this.refreshHandler
				) {
					didRefresh = true;
					await this.performRefreshOrSignOut();
					continue;
				}
				throw error;
			}
		}
	}

	private shouldRetryAfterRefresh(options: RequestOptions): boolean {
		return Boolean(this.refreshHandler && !options.skipsAuthRefresh);
	}

	private async performRefreshOrSignOut(): Promise<void> {
		if (!this.refreshHandler || !this.refreshCoordinator) {
			throw APIError.unauthorized();
		}

		try {
			await this.refreshCoordinator.refresh(() => this.refreshHandler!());
		} catch {
			await this.onAuthFailure?.();
			throw APIError.unauthorized();
		}
	}

	private async requestOnce<T>(path: string, options: RequestOptions): Promise<T> {
		const response = await this.send(path, options);
		const text = await response.text();
		const payload = text.length === 0 ? '{}' : text;

		try {
			return options.responseKeys === 'asIs'
				? // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the decode boundary, as decodeHvJson
					(JSON.parse(payload) as T)
				: decodeHvJson<T>(payload);
		} catch (cause) {
			throw APIError.decodingFailed(cause);
		}
	}

	private async requestTextOnce(path: string, options: RequestOptions): Promise<string> {
		const response = await this.send(path, options);
		return response.text();
	}

	private async requestBlobOnce(path: string, options: RequestOptions): Promise<Blob> {
		const response = await this.send(path, options);
		return response.blob();
	}

	private async requestStreamOnce(path: string, options: StreamRequestOptions): Promise<void> {
		const timeoutMs = options.timeoutMs ?? DEFAULT_SSE_TIMEOUT_MS;
		const controller = new AbortController();
		let timeout: ReturnType<typeof setTimeout> | null = null;
		const resetIdleTimeout = () => {
			if (timeout !== null) clearTimeout(timeout);
			timeout = setTimeout(() => controller.abort(), timeoutMs);
		};
		resetIdleTimeout();

		const linkedSignal = options.signal;
		const abortFromLinkedSignal = () => controller.abort();
		if (linkedSignal) {
			if (linkedSignal.aborted) controller.abort();
			else linkedSignal.addEventListener('abort', abortFromLinkedSignal, { once: true });
		}

		try {
			const response = await this.send(path, {
				...options,
				signal: controller.signal,
				headers: {
					Accept: 'text/event-stream',
					...options.headers
				}
			});

			if (!response.body) {
				throw APIError.decodingFailed(new Error('Missing response body for SSE stream'));
			}

			const parser = new SSEFrameParser();
			const reader = response.body.getReader();

			while (true) {
				// oxlint-disable-next-line typescript/no-unsafe-assignment -- the Workers types leave a response body's chunks as `any`; a fetch body only ever yields bytes
				const { done, value }: ReadableStreamReadResult<Uint8Array> = await reader.read();
				if (value) {
					resetIdleTimeout();
					await this.dispatchOutcomes(parser.feedBytes(value), options);
				}
				if (done) {
					await this.dispatchOutcomes(parser.finishBytes(), options);
					return;
				}
			}
		} catch (cause) {
			if (cause instanceof DOMException && cause.name === 'AbortError') {
				throw APIError.networkFailure(cause);
			}
			throw cause;
		} finally {
			if (timeout !== null) clearTimeout(timeout);
			linkedSignal?.removeEventListener('abort', abortFromLinkedSignal);
		}
	}

	private async dispatchOutcomes(
		outcomes: SSEOutcome[],
		options: StreamRequestOptions
	): Promise<void> {
		for (const outcome of outcomes) {
			if (outcome.type === 'event') {
				await options.onEvent?.(outcome.data);
			} else if (outcome.type === 'done') {
				await options.onDone?.();
				return;
			}
		}
	}

	private async send(path: string, options: RequestOptions): Promise<Response> {
		let url: URL;
		try {
			url = new URL(path, `${this.baseUrl}/`);
		} catch {
			throw APIError.invalidURL();
		}

		const headers = new Headers(options.headers);
		if (
			!headers.has('Content-Type') &&
			options.body !== undefined &&
			options.rawBody === undefined
		) {
			headers.set('Content-Type', 'application/json');
		}

		const requiresAuth = options.requiresAuth ?? true;
		if (requiresAuth) {
			const token = await this.tokenProvider();
			if (token) headers.set('Authorization', `Bearer ${token}`);
			const vaultId = await this.vaultProvider();
			if (vaultId && !headers.has('X-Vault-ID')) headers.set('X-Vault-ID', vaultId);
		}

		if (options.idempotencyKey) {
			headers.set('Idempotency-Key', options.idempotencyKey);
		}

		let body: BodyInit | undefined = options.rawBody;
		if (options.body !== undefined) {
			try {
				body =
					options.bodyEncoding === 'hvJson'
						? encodeHvJson(options.body)
						: JSON.stringify(options.body);
			} catch (cause) {
				throw APIError.encodingFailed(cause);
			}
		}

		let response: Response;
		try {
			response = await this.fetchImpl(url, {
				method: options.method ?? 'GET',
				headers,
				body,
				credentials: options.credentials,
				signal: options.signal
			});
		} catch (cause) {
			throw APIError.networkFailure(cause);
		}

		await this.assertOk(response);
		return response;
	}

	private async assertOk(response: Response): Promise<void> {
		const status = response.status;

		if (status === 401) throw APIError.unauthorized();

		if (status === 402) {
			const text = await response.text();
			let hints: PaymentRequiredBody | null = null;
			if (text.length > 0) {
				try {
					hints = decodeHvJson<PaymentRequiredBody>(text);
				} catch {
					hints = null;
				}
			}
			const paywallId = hints?.paywallId ?? null;
			const requiredTier = hints?.requiredTier ?? null;
			await this.onPaymentRequired?.(paywallId, requiredTier);
			throw APIError.paymentRequired(paywallId, requiredTier);
		}

		if (status === 429) {
			// A structured body wins. The server answers an exhausted free-lane
			// allowance with
			// `{"error":{"code":"free_lane_exhausted","cta":["upgrade","add_key"]}}`
			// and copy naming both ways out — and this branch used to discard the
			// body unread, so the UI rendered a flat "You've hit today's limit.
			// Try again later." and offered neither. A plain rate limit carries no
			// envelope and still takes the old path.
			const data = new Uint8Array(await response.arrayBuffer());
			if (parseStructuredAPIError(data)) {
				throw APIError.httpError(status, data);
			}
			const retryAfterHeader = response.headers.get('Retry-After');
			const retryAfter = retryAfterHeader ? Number(retryAfterHeader) : null;
			throw APIError.rateLimited(Number.isFinite(retryAfter) ? retryAfter : null);
		}

		if (status < 200 || status >= 300) {
			const data = new Uint8Array(await response.arrayBuffer());
			throw APIError.httpError(status, data);
		}
	}
}

export function createApiClient(options: ApiClientOptions = {}): ApiClient {
	return new ApiClient(options);
}
