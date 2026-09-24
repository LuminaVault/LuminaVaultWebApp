import { defineEnvVars } from '@sveltejs/kit/env';

// @migration-task Review usage of dynamic environment variables. They fall back to the empty string if not present, which may not be what you want.
export const variables = defineEnvVars({
	PUBLIC_API_BASE_URL: { public: true, static: true },
	PUBLIC_POSTHOG_HOST: { public: true, schema: (input) => input ?? '' },
	PUBLIC_GOOGLE_CLIENT_ID: { public: true, schema: (input) => input ?? '' },
	PUBLIC_APPLE_SERVICES_ID: { public: true, schema: (input) => input ?? '' },
	PUBLIC_POSTHOG_KEY: { public: true, schema: (input) => input ?? '' },
	PUBLIC_SITE_URL: { public: true, schema: (input) => input ?? '' }
});
