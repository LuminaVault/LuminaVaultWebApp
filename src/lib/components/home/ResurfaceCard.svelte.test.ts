/**
 * The Home "To revisit" card: one memory at a time from three preloaded,
 * answered optimistically, gone once all three are answered.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';

const { request, success, error } = vi.hoisted(() => ({
	request: vi.fn(),
	success: vi.fn(),
	error: vi.fn()
}));

vi.mock('svelte-sonner', () => ({ toast: { success, error } }));
vi.mock('#lib/stores/session.svelte.js', () => ({ session: { api: { request } } }));

import ResurfaceCard from './ResurfaceCard.svelte';

const items = [
	{
		memoryId: 'mem-a',
		snippet: 'Use Postgres advisory locks for the importer.',
		createdAt: '2025-10-16T09:00:00Z',
		reason: 'onThisDay',
		why: 'Saved a year ago today'
	},
	{
		memoryId: 'mem-b',
		snippet: 'Prefer short weekly reviews over long monthly ones.',
		createdAt: '2026-06-01T09:00:00Z',
		reason: 'fading',
		why: "A preference you haven't revisited since June 2026"
	}
];

function serve(review: () => Promise<unknown> = async () => ({ reviewCount: 1 })) {
	request.mockImplementation(async (path: string) => {
		if (path.startsWith('/v1/me/resurface')) return { items };
		return review();
	});
}

afterEach(() => {
	request.mockReset();
	success.mockReset();
	error.mockReset();
});

describe('ResurfaceCard', () => {
	it('shows the first memory, why it is back, and links to it', async () => {
		serve();
		render(ResurfaceCard);

		const card = page.getByRole('region', { name: 'To revisit' });
		await expect.element(card).toBeVisible();
		expect(request).toHaveBeenCalledWith('/v1/me/resurface?limit=3');
		const link = card.getByRole('link', { name: items[0].snippet });
		await expect.element(link).toHaveAttribute('href', expect.stringContaining('memory=mem-a'));
		await expect.element(card.getByText('Saved a year ago today')).toBeVisible();
		await expect.element(card.getByText('1 of 2')).toBeVisible();
		await expect
			.element(card.getByRole('button', { name: 'Soon' }))
			.toHaveAccessibleDescription('See it again in 3 days');
	});

	it('posts the answer, confirms it, and moves on to the next memory', async () => {
		serve();
		render(ResurfaceCard);
		const card = page.getByRole('region', { name: 'To revisit' });

		await card.getByRole('button', { name: 'Later' }).click();

		await expect.element(card.getByRole('link', { name: items[1].snippet })).toBeVisible();
		expect(request).toHaveBeenCalledWith('/v1/memory/mem-a/review', {
			method: 'POST',
			body: { action: 'later' }
		});
		await vi.waitFor(() => expect(success).toHaveBeenCalledWith('See it again in about a month'));
		// Focus follows the new memory, so a keyboard user hears what is next.
		await expect.element(card.getByRole('link', { name: items[1].snippet })).toHaveFocus();
	});

	it('disappears once every memory is answered', async () => {
		serve();
		render(ResurfaceCard);
		const card = page.getByRole('region', { name: 'To revisit' });

		await card.getByRole('button', { name: 'Keep' }).click();
		await expect.element(card.getByRole('link', { name: items[1].snippet })).toBeVisible();
		await card.getByRole('button', { name: 'Never' }).click();

		await expect.element(card).not.toBeInTheDocument();
		await vi.waitFor(() => expect(success).toHaveBeenCalledWith("Won't show this again"));
		expect(success).toHaveBeenCalledWith('Kept');
	});

	it('brings the memory back and says so when the review fails', async () => {
		serve(async () => {
			throw new Error('Network unavailable.');
		});
		render(ResurfaceCard);
		const card = page.getByRole('region', { name: 'To revisit' });

		await card.getByRole('button', { name: 'Soon' }).click();

		await vi.waitFor(() => expect(error).toHaveBeenCalled());
		await expect.element(card.getByRole('link', { name: items[0].snippet })).toBeVisible();
		expect(success).not.toHaveBeenCalled();
	});

	it('renders nothing when there is nothing to revisit', async () => {
		request.mockResolvedValue({ items: [] });
		render(ResurfaceCard);

		await vi.waitFor(() => expect(request).toHaveBeenCalled());
		await expect.element(page.getByRole('region', { name: 'To revisit' })).not.toBeInTheDocument();
	});
});
