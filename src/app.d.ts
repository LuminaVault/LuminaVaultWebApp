// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		interface Platform {
			env: Env;
			ctx: ExecutionContext;
			caches: CacheStorage;
			cf?: IncomingRequestCfProperties;
		}

		// Locals intentionally empty — auth is bearer-token against the LuminaVault API,
		// not server-side sessions (better-auth removed, audit W5).

		// interface Error {}
		// interface PageData {}
		// interface PageState {}
	}
}

export {};
