/**
 * `AppLinks` renders the native-app buttons on the landing page, and its whole
 * reason for existing is the two-state behaviour: a link with an `href` is a
 * real anchor, one without is inert.
 *
 * That matters because neither store listing exists yet. The failure this file
 * guards against is a button that *looks* tappable and goes nowhere — either an
 * anchor with an empty `href` (which navigates to the current page) or a
 * "coming soon" label that is still a link. Both are the kind of thing a
 * stranger hits on launch day.
 *
 * Each state is passed in through the component's `links` prop; asserting
 * against the real `APP_LINKS` would make the test pass or fail based on
 * whether someone has filled in a store URL yet.
 */

import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { AppLink } from '#lib/brand/copy.js';
import AppLinks from './AppLinks.svelte';

const pending: AppLink = {
	platform: 'android',
	label: 'Get it on Google Play',
	pendingLabel: 'Android — coming soon',
	href: null
};

const live: AppLink = {
	platform: 'ios',
	label: 'Join the iOS beta',
	pendingLabel: 'iOS — coming soon',
	href: 'https://testflight.apple.com/join/example'
};

describe('AppLinks', () => {
	it('renders a link with no href as inert text, not an anchor', async () => {
		const screen = render(AppLinks, { links: [pending] });

		await expect.element(screen.getByText('Android — coming soon')).toBeVisible();
		// The real regression: any anchor here would be a dead tap target.
		expect(screen.container.querySelectorAll('a')).toHaveLength(0);
	});

	it('renders a link with an href as a real anchor that leaves the site safely', async () => {
		const screen = render(AppLinks, { links: [live] });

		const anchor = screen.getByRole('link', { name: 'Join the iOS beta' });
		await expect.element(anchor).toBeVisible();
		await expect.element(anchor).toHaveAttribute('href', live.href!);
		// TestFlight is someone else's origin — opening it must not hand them
		// a handle back to this window.
		await expect.element(anchor).toHaveAttribute('target', '_blank');
		await expect.element(anchor).toHaveAttribute('rel', expect.stringContaining('noopener'));

		// The pending label is the fallback, so it must not also be on screen.
		expect(screen.container.textContent).not.toContain(live.pendingLabel);
	});

	it('captions a TestFlight link as a beta, and only that link', async () => {
		const screen = render(AppLinks, {
			links: [
				live,
				{ ...pending, platform: 'android', href: 'https://play.google.com/store/apps/details?id=x' }
			]
		});

		await expect.element(screen.getByText('Beta · TestFlight')).toBeVisible();
		expect(screen.container.textContent?.match(/Beta · TestFlight/g)).toHaveLength(1);
	});

	it('uses the official badge artwork for both stores', async () => {
		const screen = render(AppLinks, { links: [live, pending] });

		const srcs = [...screen.container.querySelectorAll('img')].map((img) =>
			img.getAttribute('src')
		);
		expect(srcs).toContain('/badges/download-on-the-app-store.svg');
		expect(srcs).toContain('/badges/google-play-badge.png');
	});

	it('renders each platform once when the two states are mixed', async () => {
		const screen = render(AppLinks, { links: [live, pending] });

		expect(screen.container.querySelectorAll('li')).toHaveLength(2);
		expect(screen.container.querySelectorAll('a')).toHaveLength(1);
		await expect.element(screen.getByRole('link', { name: live.label })).toBeVisible();
		await expect.element(screen.getByText(pending.pendingLabel)).toBeVisible();
	});
});
