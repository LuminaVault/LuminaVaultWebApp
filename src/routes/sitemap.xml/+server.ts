import { locales, localizeUrl } from '#lib/paraglide/runtime.js';
import { siteOrigin } from '#lib/brand/site.js';

export const prerender = true;

/**
 * Only the routes a signed-out crawler can actually fetch. Everything under
 * `(app)` bounces to /login, and listing it would spend crawl budget on
 * redirects.
 */
const PUBLIC_PATHS = ['/', '/register', '/login', '/privacy', '/terms', '/support', '/connect'];

export function GET() {
	const origin = siteOrigin();
	const urls = PUBLIC_PATHS.flatMap((path) =>
		locales.map((locale) => {
			// Paraglide owns the locale-prefix rule (en bare, es/pt under
			// /<locale>) via its generated urlPatterns — don't re-derive it here.
			const loc = localizeUrl(`${origin}${path}`, { locale }).href;
			return `\t<url>\n\t\t<loc>${loc}</loc>\n\t\t<changefreq>weekly</changefreq>\n\t</url>`;
		})
	).join('\n');

	return new Response(
		`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
		{ headers: { 'Content-Type': 'application/xml' } }
	);
}
