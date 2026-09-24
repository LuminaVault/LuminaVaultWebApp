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
 * The share image. 1200×630 (roughly 1.9:1) is the size every major crawler
 * crops `summary_large_image` cards to — this asset is NOT that. It is
 * `hermie-hero.png`, 687×1024 (portrait), because nothing landscape exists in
 * a crawler-supported format: `static/brand/` has one landscape asset
 * (`get-started-hero.webp`, 2048×1152) but X/Twitter's card renderer does not
 * support `.webp`, and every PNG/JPG in the directory is portrait or square.
 * A portrait image under `summary_large_image` gets center-cropped to a 2:1
 * slice, which is a known-mediocre but working fallback. Don't "fix" this by
 * switching to the `.webp` — that makes Twitter/X cards silently render
 * nothing. Swap this path once a landscape PNG/JPG hero exists.
 */
export const OG_IMAGE_PATH = '/brand/hermie-hero.png';
