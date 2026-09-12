/**
 * Which third-party sign-in buttons this deployment can show.
 *
 * A provider appears only when its public client id is configured, because the
 * server rejects an exchange for a provider whose audience list is empty with
 * 404 "unsupported provider" — a button that can only fail is worse than no
 * button. Apple in particular stays hidden until the Services ID exists, since
 * it needs Apple Developer console setup (Services ID, return URL, domain
 * association file) that no amount of front-end code can substitute for.
 */

export type OAuthProviderName = 'google' | 'apple';

export interface ConfiguredProvider {
	provider: OAuthProviderName;
	clientId: string;
}

/**
 * The public env this reads: `PUBLIC_GOOGLE_CLIENT_ID` and
 * `PUBLIC_APPLE_SERVICES_ID`. Typed as an open record rather than those two
 * keys so `$env/dynamic/public` — whose type is an index signature over
 * `PUBLIC_${string}` — can be passed straight in.
 */
export type OAuthEnv = Readonly<Record<string, string | undefined>>;

export function configuredProviders(env: OAuthEnv): ConfiguredProvider[] {
	const candidates: Array<[OAuthProviderName, string | undefined]> = [
		['google', env.PUBLIC_GOOGLE_CLIENT_ID],
		['apple', env.PUBLIC_APPLE_SERVICES_ID]
	];

	return candidates.flatMap(([provider, raw]) => {
		const clientId = raw?.trim();
		return clientId ? [{ provider, clientId }] : [];
	});
}

/**
 * Loads a third-party SDK once per document. Resolves when the script's `load`
 * fires and rejects on `error`, so a blocked CDN surfaces as a failed sign-in
 * rather than a button that silently does nothing.
 */
export function loadScriptOnce(src: string): Promise<void> {
	if (typeof document === 'undefined') return Promise.resolve();

	const existing = document.querySelector<HTMLScriptElement>(`script[data-oauth-src="${src}"]`);
	if (existing) {
		return existing.dataset.loaded === 'true'
			? Promise.resolve()
			: new Promise((resolve, reject) => {
					existing.addEventListener('load', () => resolve(), { once: true });
					existing.addEventListener('error', () => reject(new Error(`failed to load ${src}`)), {
						once: true
					});
				});
	}

	return new Promise((resolve, reject) => {
		const script = document.createElement('script');
		script.src = src;
		script.async = true;
		script.dataset.oauthSrc = src;
		script.addEventListener(
			'load',
			() => {
				script.dataset.loaded = 'true';
				resolve();
			},
			{ once: true }
		);
		script.addEventListener('error', () => reject(new Error(`failed to load ${src}`)), {
			once: true
		});
		document.head.appendChild(script);
	});
}

export const GOOGLE_SDK_SRC = 'https://accounts.google.com/gsi/client';
export const APPLE_SDK_SRC =
	'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js';
