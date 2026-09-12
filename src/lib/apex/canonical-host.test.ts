import { describe, expect, it } from 'vitest';
import { canonicalRedirect, isApexHost } from './canonical-host';

describe('canonicalRedirect', () => {
	it('sends the apex root to the app host', () => {
		expect(canonicalRedirect('luminavault.fyi', '/')).toBe('https://app.luminavault.fyi/');
	});

	it('preserves path and query', () => {
		expect(canonicalRedirect('luminavault.fyi', '/login?next=%2Fvault')).toBe(
			'https://app.luminavault.fyi/login?next=%2Fvault'
		);
	});

	it('treats www as the apex', () => {
		expect(canonicalRedirect('www.luminavault.fyi', '/terms')).toBe(
			'https://app.luminavault.fyi/terms'
		);
	});

	it('ignores a port, so local dev matches too', () => {
		expect(canonicalRedirect('luminavault.fyi:8789', '/')).toBe('https://app.luminavault.fyi/');
	});

	it('is case-insensitive about the host', () => {
		expect(canonicalRedirect('LuminaVault.fyi', '/')).toBe('https://app.luminavault.fyi/');
	});

	// The one that matters: Apple does not follow redirects when fetching these.
	it('never redirects the apple-app-site-association file', () => {
		expect(canonicalRedirect('luminavault.fyi', '/.well-known/apple-app-site-association')).toBe(
			null
		);
	});

	it('never redirects the Apple domain-verification file', () => {
		expect(
			canonicalRedirect('luminavault.fyi', '/.well-known/apple-developer-domain-association.txt')
		).toBe(null);
	});

	it('leaves the app host alone', () => {
		expect(canonicalRedirect('app.luminavault.fyi', '/')).toBe(null);
		expect(
			canonicalRedirect('app.luminavault.fyi', '/.well-known/apple-app-site-association')
		).toBe(null);
	});

	it('leaves the api host alone', () => {
		expect(canonicalRedirect('api.luminavault.fyi', '/')).toBe(null);
	});

	it('does not match a lookalike suffix', () => {
		expect(canonicalRedirect('notluminavault.fyi', '/')).toBe(null);
		expect(canonicalRedirect('luminavault.fyi.evil.test', '/')).toBe(null);
	});

	it('handles a missing host header', () => {
		expect(canonicalRedirect(null, '/')).toBe(null);
	});
});

// Regression: the hook must decide on the Host header before it touches
// `url.search`, because SvelteKit throws on that during prerendering and the
// prerenderer runs every hook. The prerender host must therefore read as
// "not the apex".
describe('isApexHost', () => {
	it('is true for the apex and www', () => {
		expect(isApexHost('luminavault.fyi')).toBe(true);
		expect(isApexHost('www.luminavault.fyi')).toBe(true);
	});

	it('is false for the app, the api, and the prerender host', () => {
		expect(isApexHost('app.luminavault.fyi')).toBe(false);
		expect(isApexHost('api.luminavault.fyi')).toBe(false);
		expect(isApexHost('sveltekit-prerender')).toBe(false);
		expect(isApexHost(null)).toBe(false);
	});
});
