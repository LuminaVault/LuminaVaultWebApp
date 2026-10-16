/**
 * The recap dialog: opens on the week Home already has, fetches 30 days only
 * when asked, and makes the chart readable without hover or colour.
 */

import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import RecapDialog from './RecapDialog.svelte';
import { sampleRecap } from '#lib/recap/fixtures.js';

vi.mock('svelte-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function api(month = sampleRecap({ range: '30d', start: '2026-09-17' })) {
	return { request: vi.fn().mockResolvedValue(month) };
}

describe('RecapDialog', () => {
	it('opens on the week it was handed, with no request', async () => {
		const client = api();
		render(RecapDialog, { open: true, initial: sampleRecap(), api: client as never });

		await expect.element(page.getByRole('heading', { name: 'Last 7 days' })).toBeVisible();
		await expect.element(page.getByText(/Oct 10 – Oct 16 · Private to you/)).toBeVisible();
		await expect.element(page.getByText('+3 vs previous 7 days')).toBeVisible();
		expect(client.request).not.toHaveBeenCalled();
	});

	it('spells out a day when its bar is chosen, by click or keyboard', async () => {
		render(RecapDialog, { open: true, initial: sampleRecap(), api: api() as never });

		await expect.element(page.getByText('Tap a day to see its breakdown.')).toBeVisible();
		const bar = page.getByRole('button', { name: /Oct 15: 2 captures, 1 learned/ });
		await bar.click();
		await expect.element(bar).toHaveAttribute('aria-pressed', 'true');
		await expect
			.element(page.getByText('· 2 captures · 1 learned · 2 asked · 1 reviewed'))
			.toBeVisible();

		// Enter on the same bar deselects it again.
		(bar.element() as SVGGElement).focus();
		(bar.element() as SVGGElement).dispatchEvent(
			new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
		);
		await expect.element(bar).toHaveAttribute('aria-pressed', 'false');
	});

	it('fetches thirty days only when that tab is chosen', async () => {
		const client = api();
		render(RecapDialog, { open: true, initial: sampleRecap(), api: client as never });

		await page.getByRole('tab', { name: '30 days' }).click();

		await expect.element(page.getByRole('heading', { name: 'Last 30 days' })).toBeVisible();
		expect(client.request).toHaveBeenCalledWith('/v1/me/recap?range=30d');
		await expect.element(page.getByText(/Sep 17 – Oct 16/)).toBeVisible();
	});

	it('links memory highlights and leaves achievements as text', async () => {
		render(RecapDialog, { open: true, initial: sampleRecap(), api: api() as never });

		const decision = page.getByRole('link', { name: /Move the clinic appointment/ });
		await expect
			.element(decision)
			.toHaveAttribute('href', expect.stringContaining('memory=mem-secret'));
		await expect.element(page.getByText('First capture')).toBeVisible();
		expect(page.getByRole('link', { name: /First capture/ }).elements()).toHaveLength(0);
	});
});
