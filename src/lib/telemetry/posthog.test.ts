import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/env', () => ({ browser: true }));
vi.mock('$app/env/public', () => ({
	PUBLIC_POSTHOG_KEY: 'phc_test',
	PUBLIC_POSTHOG_HOST: 'https://eu.i.posthog.com/'
}));

const { DEFAULT_POSTHOG_HOST, Telemetry, normalizeHost, telemetryConfigFromEnv } =
	await import('./posthog');

function fakeSdk() {
	const calls: string[] = [];
	let distinctId = 'anon';
	const sdk = {
		init: vi.fn((token: string, config: Record<string, unknown>) => {
			calls.push(`init:${token}:${String(config.api_host)}`);
		}),
		capture: vi.fn((event: string) => {
			calls.push(`capture:${event}`);
		}),
		identify: vi.fn((id: string) => {
			distinctId = id;
			calls.push(`identify:${id}`);
		}),
		reset: vi.fn(() => {
			distinctId = 'anon';
			calls.push('reset');
		}),
		get_distinct_id: () => distinctId
	};
	return { sdk, calls };
}

function memoryStorage() {
	const map = new Map<string, string>();
	return {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => {
			map.set(key, value);
		}
	};
}

describe('normalizeHost / telemetryConfigFromEnv', () => {
	it('falls back to the EU host and strips paths so the value is a CSP origin', () => {
		expect(normalizeHost(undefined)).toBe(DEFAULT_POSTHOG_HOST);
		expect(normalizeHost('')).toBe(DEFAULT_POSTHOG_HOST);
		expect(normalizeHost('not a url')).toBe(DEFAULT_POSTHOG_HOST);
		expect(normalizeHost('https://us.i.posthog.com/ingest/')).toBe('https://us.i.posthog.com');
	});

	it('reads the public env', () => {
		expect(telemetryConfigFromEnv()).toEqual({ key: 'phc_test', host: 'https://eu.i.posthog.com' });
	});
});

describe('Telemetry', () => {
	let loaded: ReturnType<typeof fakeSdk>;

	beforeEach(() => {
		loaded = fakeSdk();
	});

	it('is a no-op without a key: never loads the SDK', async () => {
		const loader = vi.fn(async () => loaded.sdk);
		const telemetry = new Telemetry({ key: '', host: DEFAULT_POSTHOG_HOST }, { loader });

		expect(telemetry.enabled).toBe(false);
		telemetry.capture('web_login_completed');
		telemetry.identify('u1');
		telemetry.reset();
		await telemetry.init();

		expect(loader).not.toHaveBeenCalled();
		expect(loaded.calls).toEqual([]);
	});

	it('is a no-op outside the browser even with a key', async () => {
		const loader = vi.fn(async () => loaded.sdk);
		const telemetry = new Telemetry(
			{ key: 'phc', host: DEFAULT_POSTHOG_HOST },
			{ loader, browser: false }
		);
		telemetry.capture('$pageview');
		await telemetry.init();
		expect(loader).not.toHaveBeenCalled();
	});

	it('initialises with the host and replays queued calls in order once loaded', async () => {
		let release!: (sdk: typeof loaded.sdk) => void;
		const loader = () =>
			new Promise<typeof loaded.sdk>((resolve) => {
				release = resolve;
			});
		const telemetry = new Telemetry({ key: 'phc', host: 'https://eu.i.posthog.com' }, { loader });

		telemetry.identify('user-1');
		telemetry.capture('web_register_started');
		telemetry.capture('web_register_completed', { method: 'password' });
		expect(loaded.calls).toEqual([]);

		release(loaded.sdk);
		await telemetry.init();

		expect(loaded.calls).toEqual([
			'init:phc:https://eu.i.posthog.com',
			'identify:user-1',
			'capture:web_register_started',
			'capture:web_register_completed'
		]);
		expect(loaded.sdk.init).toHaveBeenCalledWith(
			'phc',
			expect.objectContaining({
				capture_pageview: false,
				autocapture: false,
				disable_session_recording: true,
				disable_external_dependency_loading: true,
				person_profiles: 'identified_only'
			})
		);
	});

	it('sends straight through after load, skips re-identifying the same id, and resets', async () => {
		const telemetry = new Telemetry(
			{ key: 'phc', host: DEFAULT_POSTHOG_HOST },
			{ loader: async () => loaded.sdk }
		);
		await telemetry.init();

		telemetry.identify('user-1');
		telemetry.identify('user-1');
		telemetry.capture('web_vault_created');
		telemetry.reset();
		telemetry.identify('user-2');

		expect(loaded.calls).toEqual([
			`init:phc:${DEFAULT_POSTHOG_HOST}`,
			'identify:user-1',
			'capture:web_vault_created',
			'reset',
			'identify:user-2'
		]);
	});

	it('swallows a failed SDK load and stays silent afterwards', async () => {
		const telemetry = new Telemetry(
			{ key: 'phc', host: DEFAULT_POSTHOG_HOST },
			{
				loader: async () => {
					throw new Error('blocked');
				}
			}
		);
		telemetry.capture('$pageview');
		await expect(telemetry.init()).resolves.toBeUndefined();
		expect(telemetry.enabled).toBe(false);
		telemetry.capture('$pageview');
		expect(loaded.calls).toEqual([]);
	});

	it('captureOnce fires once per user per browser', async () => {
		let user: string | null = 'user-1';
		const telemetry = new Telemetry(
			{ key: 'phc', host: DEFAULT_POSTHOG_HOST },
			{ loader: async () => loaded.sdk, storage: memoryStorage(), userId: () => user }
		);
		await telemetry.init();

		expect(telemetry.captureOnce('web_first_capture')).toBe(true);
		expect(telemetry.captureOnce('web_first_capture')).toBe(false);
		user = 'user-2';
		expect(telemetry.captureOnce('web_first_capture')).toBe(true);
		expect(telemetry.captureOnce('web_chat_first_answer')).toBe(true);

		expect(loaded.calls.filter((c) => c.startsWith('capture:'))).toEqual([
			'capture:web_first_capture',
			'capture:web_first_capture',
			'capture:web_chat_first_answer'
		]);
	});

	it('captureOnce is false when disabled and leaves storage alone', () => {
		const storage = memoryStorage();
		const setItem = vi.spyOn(storage, 'setItem');
		const telemetry = new Telemetry({ key: '', host: DEFAULT_POSTHOG_HOST }, { storage });
		expect(telemetry.captureOnce('web_first_capture')).toBe(false);
		expect(setItem).not.toHaveBeenCalled();
	});
});
