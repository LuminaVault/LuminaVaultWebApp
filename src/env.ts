import { defineEnvVars } from '@sveltejs/kit/env';

// Dynamic public vars are optional: every reader treats an empty string as
// "not configured" (telemetry off, OAuth button hidden, production site origin).
export const variables = defineEnvVars({
	PUBLIC_API_BASE_URL: { public: true, static: true },
	PUBLIC_POSTHOG_HOST: { public: true, schema: (input) => input ?? '' },
	PUBLIC_GOOGLE_CLIENT_ID: { public: true, schema: (input) => input ?? '' },
	PUBLIC_APPLE_SERVICES_ID: { public: true, schema: (input) => input ?? '' },
	PUBLIC_POSTHOG_KEY: { public: true, schema: (input) => input ?? '' },
	PUBLIC_SITE_URL: { public: true, schema: (input) => input ?? '' }
});
