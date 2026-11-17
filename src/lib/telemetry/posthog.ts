/**
 * Product analytics for the web app — a thin, testable wrapper around
 * `posthog-js`.
 *
 * - Client only. Every method is a no-op during SSR and prerender.
 * - No-op when `PUBLIC_POSTHOG_KEY` is empty, so local dev and forks send
 *   nothing without having to touch code.
 * - `posthog-js` is loaded with a dynamic `import()` from our own bundle, not
 *   an external `<script>`, so `script-src 'self'` stays as it is; only
 *   `connect-src` needs the PostHog host (see `src/hooks.server.ts`).
 * - Calls made before the SDK finishes loading are queued and replayed in
 *   order, so a capture on the first paint is not lost.
 * - `identify` is by user id only — never the email.
 *
 * Event names are the funnel the audit asked for (`AUDIT-2026-09-02.md`,
 * M-04): `web_register_started`, `web_register_completed`,
 * `web_login_completed`, `web_vault_created`, `web_first_capture`,
 * `web_chat_first_answer`, plus `$pageview` on every client navigation.
 * The Hermes mirror actions add `web_mirror_sync`, `web_mirror_vault_import`,
 * `web_mirror_vault_create`, `web_mirror_sessions_import` and
 * `web_mirror_compile_installed`, each fired once the server confirmed, and
 * `web_hermes_dashboard_linked` when a BYO dashboard is linked — that one
 * carries the probe outcome (`mode`, `ok`) and deliberately nothing else: the
 * dashboard URL and token never reach telemetry.
 */

import { browser } from '$app/env';
// Dynamic rather than `static: true` in `src/env.ts`: a static var fails the build when the
// variable is absent, and CI / the deploy workflow only set
// `PUBLIC_API_BASE_URL`. Dynamic public env is still baked into prerendered
// pages and forwarded to the client, so the behaviour is the same.
import { PUBLIC_POSTHOG_KEY, PUBLIC_POSTHOG_HOST } from '$app/env/public';

export const DEFAULT_POSTHOG_HOST = 'https://eu.i.posthog.com';

export type TelemetryEvent =
	| '$pageview'
	| 'web_register_started'
	| 'web_register_completed'
	| 'web_login_completed'
	| 'web_vault_created'
	| 'web_first_capture'
	| 'web_chat_first_answer'
	| 'web_mirror_sync'
	| 'web_mirror_vault_import'
	| 'web_mirror_vault_create'
	| 'web_mirror_sessions_import'
	| 'web_mirror_compile_installed'
	// Linking a BYO Hermes dashboard. Carries the probe outcome only — never
	// the URL, the host or any part of the token.
	| 'web_hermes_dashboard_linked'
	// "Get started with Hermie" (docs/guided-start.md § Analytics). iOS and
	// Android send these names unprefixed; the `web_` here is this file's own
	// convention, and the `step` property is identical across platforms so the
	// funnel needs no mapping. Properties: `step` (one of `save_memory`,
	// `sync_learn`, `ask`), `source` (`auto` | `settings`), `elapsed_ms`, and
	// `completed_elsewhere` on completions.
	| 'web_guided_start_card_shown'
	| 'web_guided_start_step_started'
	| 'web_guided_start_step_completed'
	| 'web_guided_start_step_skipped'
	| 'web_guided_start_step_timed_out'
	| 'web_guided_start_dismissed'
	| 'web_guided_start_reopened'
	| 'web_guided_start_completed'
	// The /welcome/[step] questionnaire (lib/onboarding/funnel-telemetry.ts).
	// iOS sends these unprefixed as `onboarding_funnel_*`; `step` uses the iOS
	// names so one funnel covers both.
	| 'web_onboarding_funnel_view'
	| 'web_onboarding_funnel_advance'
	| 'web_onboarding_funnel_back'
	| 'web_onboarding_funnel_answer'
	| 'web_onboarding_funnel_completed'
	// Year / month in review (/recap). Properties: `period` (`year` | `month`),
	// plus `kind` and `index` on card views and `method` (`share` |
	// `download`) on shares. Never a number, tag or theme from the recap.
	| 'web_recap_opened'
	| 'web_recap_card_viewed'
	| 'web_recap_completed'
	| 'web_recap_shared'
	// "Join us on Discord". Unprefixed because the name is shared with iOS and
	// the other apps; `surface` (`settings` | `footer`) says where it was tapped.
	| 'discord_link_clicked';

export type TelemetryProperties = Record<string, string | number | boolean | null | undefined>;

/** The slice of `posthog-js` this module touches. Kept minimal so tests can fake it. */
export interface PostHogLike {
	init(token: string, config: Record<string, unknown>): unknown;
	capture(event: string, properties?: Record<string, unknown>): unknown;
	identify(distinctId: string, properties?: Record<string, unknown>): unknown;
	reset(): unknown;
	get_distinct_id?(): string;
}

export interface TelemetryConfig {
	key: string;
	host: string;
}

export interface TelemetryOptions {
	/** Whether we are in a browser. Defaults to SvelteKit's `browser`. */
	browser?: boolean;
	/** Resolves `posthog-js`; defaults to a dynamic import of the real SDK. */
	loader?: () => Promise<PostHogLike>;
	/** Per-user "only once" memory. Defaults to `localStorage`. */
	storage?: Pick<Storage, 'getItem' | 'setItem'>;
	/** Returns the current user id, used to scope once-only events. */
	userId?: () => string | null;
}

/** Trailing slashes and paths are stripped so the value doubles as a CSP origin. */
export function normalizeHost(raw: string | undefined | null): string {
	const candidate = (raw ?? '').trim();
	if (candidate.length === 0) return DEFAULT_POSTHOG_HOST;
	try {
		return new URL(candidate).origin;
	} catch {
		return DEFAULT_POSTHOG_HOST;
	}
}

/** Reads the public env; exported so the CSP hook and the client agree on the host. */
export function telemetryConfigFromEnv(): TelemetryConfig {
	return {
		key: (PUBLIC_POSTHOG_KEY ?? '').trim(),
		host: normalizeHost(PUBLIC_POSTHOG_HOST)
	};
}

type Pending =
	| {
			op: 'capture';
			event: string;
			properties?: Record<string, unknown>;
	  }
	| { op: 'identify'; distinctId: string }
	| { op: 'reset' };

export class Telemetry {
	private readonly config: TelemetryConfig;
	private readonly isBrowser: boolean;
	private readonly loader: () => Promise<PostHogLike>;
	private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null;
	private readonly userId: () => string | null;

	private client: PostHogLike | null = null;
	private loading: Promise<void> | null = null;
	private failed = false;
	private readonly queue: Pending[] = [];

	constructor(config: TelemetryConfig, options: TelemetryOptions = {}) {
		this.config = config;
		this.isBrowser = options.browser ?? browser;
		this.loader = options.loader ?? defaultLoader;
		this.storage = options.storage ?? (this.isBrowser ? safeLocalStorage() : null);
		this.userId = options.userId ?? (() => null);
	}

	/** True when a key is configured and we are in a browser. */
	get enabled(): boolean {
		return this.isBrowser && this.config.key.length > 0 && !this.failed;
	}

	/**
	 * Starts loading the SDK. Safe to call more than once; safe to call when
	 * disabled (it does nothing). Never throws — a blocked or missing SDK must
	 * not take the app down with it.
	 */
	init(): Promise<void> {
		if (!this.enabled) return Promise.resolve();
		if (this.loading) return this.loading;
		this.loading = this.loader()
			// oxlint-disable-next-line promise/always-return -- the chain is a Promise<void>: the catch below is its last step, not a consumer of a value
			.then((sdk) => {
				sdk.init(this.config.key, {
					api_host: this.config.host,
					// Pageviews are captured from `afterNavigate` so SPA navigations count.
					capture_pageview: false,
					capture_pageleave: true,
					autocapture: false,
					disable_session_recording: true,
					disable_surveys: true,
					// Nothing may be fetched as a <script> from a third-party host:
					// `script-src 'self'` is deliberate (see hooks.server.ts).
					disable_external_dependency_loading: true,
					person_profiles: 'identified_only',
					persistence: 'localStorage+cookie'
				});
				this.client = sdk;
				for (const pending of this.queue.splice(0)) this.apply(pending);
			})
			.catch(() => {
				this.failed = true;
				this.queue.length = 0;
			});
		return this.loading;
	}

	capture(event: TelemetryEvent, properties?: TelemetryProperties): void {
		this.enqueue({ op: 'capture', event, properties });
	}

	/**
	 * Captures `event` at most once per user on this browser. The "once" is
	 * remembered locally, so a fresh browser fires it again — PostHog dedupes
	 * on its side via the distinct id when it matters.
	 */
	captureOnce(event: TelemetryEvent, properties?: TelemetryProperties): boolean {
		if (!this.enabled) return false;
		const key = `lv.telemetry.${event}.${this.userId() ?? 'anonymous'}`;
		if (this.storage?.getItem(key)) return false;
		try {
			this.storage?.setItem(key, new Date().toISOString());
		} catch {
			// Storage full or blocked: still send the event, just without the memo.
		}
		this.capture(event, properties);
		return true;
	}

	identify(distinctId: string): void {
		if (!distinctId) return;
		this.enqueue({ op: 'identify', distinctId });
	}

	reset(): void {
		this.enqueue({ op: 'reset' });
	}

	private enqueue(pending: Pending): void {
		if (!this.enabled) return;
		if (this.client) {
			this.apply(pending);
			return;
		}
		this.queue.push(pending);
		void this.init();
	}

	private apply(pending: Pending): void {
		const client = this.client;
		if (!client) return;
		try {
			switch (pending.op) {
				case 'capture':
					client.capture(pending.event, pending.properties);
					break;
				case 'identify':
					// Re-identifying the same id is a no-op in posthog-js, but skipping
					// it keeps the queue quiet on every session refresh.
					if (client.get_distinct_id?.() !== pending.distinctId) {
						client.identify(pending.distinctId);
					}
					break;
				case 'reset':
					client.reset();
					break;
			}
		} catch {
			// Analytics must never surface as an app error.
		}
	}
}

async function defaultLoader(): Promise<PostHogLike> {
	const mod = await import('posthog-js');
	return mod.default as unknown as PostHogLike;
}

function safeLocalStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		return null;
	}
}

/** The app-wide instance. Bound lazily to the session's user id in `session.svelte.ts`. */
export const telemetry = new Telemetry(telemetryConfigFromEnv(), {
	userId: () => currentUserId
});

let currentUserId: string | null = null;

/** Called by the session store so once-only events are scoped to the signed-in user. */
export function setTelemetryUser(userId: string | null): void {
	currentUserId = userId;
}
