/**
 * "What I learned this week" on /today: both groups, keep/forget answered
 * optimistically, Edit opening the memory, and the empty state.
 */

import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';

vi.mock('svelte-sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { createLearnedDigest } from '#lib/learned/learned-digest.svelte.js';
import { LEARNED_EMPTY, LEARNED_FAILED, type LearnedDigest } from '#lib/learned/learned.js';
import LearnedThisWeek from './LearnedThisWeek.svelte';

const digest: LearnedDigest = {
	since: '2026-10-13T18:00:00Z',
	until: '2026-10-20T18:00:00Z',
	soulChanges: [
		{
			id: 'chg-1',
			title: 'You prefer short answers',
			summary: 'Lead with the answer, then the detail.',
			createdAt: '2026-10-18T09:00:00Z'
		}
	],
	memories: [
		{
			id: 'mem-1',
			snippet: 'Use advisory locks for the importer.',
			kind: 'decision',
			reviewState: 'pending',
			createdAt: '2026-10-17T09:00:00Z'
		}
	]
};

async function setup(
	answer: (path: string) => Promise<unknown> = async () => ({}),
	body: LearnedDigest = digest
) {
	const request = vi.fn(async (path: string) =>
		path.startsWith('/v1/me/learned') ? body : answer(path)
	);
	const notify = { success: vi.fn(), error: vi.fn() };
	const state = createLearnedDigest({ api: { request } as never, notify });
	await state.load();
	render(LearnedThisWeek, { digest: state, locale: 'en-US' });
	return {
		request,
		notify,
		section: page.getByRole('region', { name: 'What I learned this week' })
	};
}

describe('LearnedThisWeek', () => {
	it('shows the window, privacy note and both groups', async () => {
		const { section } = await setup();

		await expect.element(section.getByText('Oct 13 – Oct 20')).toBeVisible();
		await expect.element(section.getByText('Private to you')).toBeVisible();
		await expect
			.element(
				section.getByRole('region', { name: 'About you' }).getByText(digest.soulChanges[0].title)
			)
			.toBeVisible();
		const decisions = section.getByRole('region', { name: 'Your decisions & preferences' });
		await expect.element(decisions.getByText(digest.memories[0].snippet)).toBeVisible();
		await expect.element(decisions.getByText('Decision', { exact: true })).toBeVisible();
		await expect
			.element(decisions.getByRole('link', { name: 'Edit' }))
			.toHaveAttribute('href', expect.stringContaining('memories?memory=mem-1'));
	});

	it('keeps a SOUL change: gone at once, approved on the server', async () => {
		const { request, notify, section } = await setup();
		const about = section.getByRole('region', { name: 'About you' });

		await about.getByRole('button', { name: 'Keep' }).click();

		await expect.element(about).not.toBeInTheDocument();
		expect(request).toHaveBeenCalledWith('/v1/me/improvement/changes/chg-1/approve', {
			method: 'POST'
		});
		await vi.waitFor(() => expect(notify.success).toHaveBeenCalledWith('Kept'));
	});

	it('brings a forgotten memory back when the server refuses', async () => {
		const { request, notify, section } = await setup(async () => {
			throw new Error('Network unavailable.');
		});
		const decisions = section.getByRole('region', { name: 'Your decisions & preferences' });

		await decisions.getByRole('button', { name: 'Forget' }).click();

		await vi.waitFor(() =>
			expect(notify.error).toHaveBeenCalledWith(LEARNED_FAILED, expect.any(String))
		);
		await expect.element(decisions.getByText(digest.memories[0].snippet)).toBeVisible();
		expect(request).toHaveBeenCalledWith('/v1/memory/mem-1', {
			method: 'PATCH',
			body: { reviewState: 'rejected' }
		});
	});

	it('says there is nothing new once everything is answered', async () => {
		const { section } = await setup(async () => ({}), {
			...digest,
			soulChanges: [],
			memories: [digest.memories[0]]
		});

		await section.getByRole('button', { name: 'Keep' }).click();

		await expect.element(section.getByText(LEARNED_EMPTY)).toBeVisible();
	});
});
