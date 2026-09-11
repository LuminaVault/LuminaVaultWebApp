/**
 * The canonical origin. `og:image` is resolved by crawlers against the page
 * URL, so a relative path silently breaks every link preview — and the value
 * differs per environment, which is exactly the kind of thing that is wrong
 * in production and right in dev.
 */

import { describe, expect, it } from 'vitest';
import { absoluteUrl, normalizeOrigin } from './site';

describe('normalizeOrigin', () => {
	it('strips a trailing slash', () => {
		expect(normalizeOrigin('https://app.luminavault.fyi/')).toBe('https://app.luminavault.fyi');
	});

	it('keeps a bare origin unchanged', () => {
		expect(normalizeOrigin('https://app.luminavault.fyi')).toBe('https://app.luminavault.fyi');
	});

	it('reduces a URL with a path to its origin', () => {
		expect(normalizeOrigin('https://app.luminavault.fyi/home?x=1')).toBe(
			'https://app.luminavault.fyi'
		);
	});

	it('falls back to the production origin when the value is empty or junk', () => {
		expect(normalizeOrigin('')).toBe('https://app.luminavault.fyi');
		expect(normalizeOrigin('not a url')).toBe('https://app.luminavault.fyi');
	});
});

describe('absoluteUrl', () => {
	it('joins a root-relative path onto the origin', () => {
		expect(absoluteUrl('/brand/hermie-hero.png')).toMatch(
			/^https?:\/\/[^/]+\/brand\/hermie-hero\.png$/
		);
	});

	it('does not double the slash', () => {
		expect(absoluteUrl('/privacy')).not.toContain('//privacy');
	});

	it('returns an already-absolute URL untouched', () => {
		expect(absoluteUrl('https://example.com/a.png')).toBe('https://example.com/a.png');
	});
});
