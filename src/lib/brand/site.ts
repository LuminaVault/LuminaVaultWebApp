import { PUBLIC_SITE_URL } from '$app/env/public';

/**
 * Where this deployment lives. Crawlers resolve `og:image` against the page
 * URL, so the image reference has to be absolute, and the value is per
 * environment — staging must not advertise the production origin.
 *
 * Dynamic rather than `static: true` in `src/env.ts`: it is read on the server during
 * SSR and the sitemap route, and a missing value must degrade rather than
 * fail the build.
 */
const PRODUCTION_ORIGIN = 'https://app.luminavault.fyi';

/** The origin of `value`, or the production origin when it is empty or unparseable. */
export function normalizeOrigin(value: string | undefined | null): string {
	if (!value) return PRODUCTION_ORIGIN;
	try {
		return new URL(value).origin;
	} catch {
		return PRODUCTION_ORIGIN;
	}
}

/** This deployment's canonical origin, no trailing slash. */
export function siteOrigin(): string {
	return normalizeOrigin(PUBLIC_SITE_URL);
}

/** `path` as an absolute URL. An input that is already absolute passes through. */
export function absoluteUrl(path: string): string {
	if (/^https?:\/\//i.test(path)) return path;
	return `${siteOrigin()}${path.startsWith('/') ? path : `/${path}`}`;
}

/**
 * The share image: 1200×630, cropped from the Memory Keeper key art. PNG on
 * purpose — X/Twitter's card renderer does not support `.webp`, so switching
 * format makes those cards silently render nothing.
 */
export const OG_IMAGE_PATH = '/brand/og.png';
