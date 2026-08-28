/**
 * The four consolidated routes still resolve for anyone holding an old link.
 *
 * Achievements and Health became tabs of Today, Boards became a tab of Teams,
 * and the Workflows listing was folded into Studio. Each old path keeps a
 * `+page.ts` whose only job is `redirect(308, …)`. 308 rather than 302 is the
 * contract — it tells caches and crawlers the move is permanent and preserves
 * the method — so the status code is asserted, not just the destination.
 */

import { expect, gotoApp, shellEyebrow, shellTitle, test } from './fixtures/app';
import { REDIRECTS } from './fixtures/routes';

test.describe('legacy route redirects', () => {
	for (const { from, to, title, eyebrow } of REDIRECTS) {
		test(`${from} → 308 → ${to}`, async ({ page, request, baseURL }) => {
			// The redirect is issued by a universal `load`, so a cold GET gets it
			// from the server. `maxRedirects: 0` keeps the raw status visible.
			const response = await request.get(from, { maxRedirects: 0 });
			expect(response.status()).toBe(308);

			const location = response.headers()['location'];
			expect(location, `${from} sent no Location header`).toBeTruthy();
			expect(new URL(location, baseURL).pathname).toBe(to);

			// And the destination is a real, rendered page — not just a 200.
			await gotoApp(page, from);
			await expect(page).toHaveURL(new RegExp(`${to}$`));
			await expect(shellTitle(page)).toHaveText(title);
			await expect(shellEyebrow(page)).toHaveText(eyebrow);
			await expect(page.locator('main').getByRole('alert')).toHaveCount(0);
		});
	}
});
