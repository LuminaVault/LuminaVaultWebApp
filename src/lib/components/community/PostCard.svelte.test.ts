/**
 * A Community post card: AI posts carry the server's `aiLabel` verbatim and
 * never offer report or block; a member's post does.
 */

import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';

vi.mock('#lib/stores/session.svelte.js', () => ({ session: { api: { request: vi.fn() } } }));

import PostCard from './PostCard.svelte';
import type { CommunityPost } from '#lib/community/types.js';

const base: CommunityPost = {
	id: 'p1',
	title: 'Weekly review prompts',
	body: 'What do you ask yourself on Fridays?',
	author: { kind: 'user', profileId: 'prof-1', handle: 'ana', displayName: 'Ana' },
	isDailyPost: false,
	status: 'visible',
	replyCount: 2,
	reactionCount: 0,
	viewerReacted: false,
	isOwn: false,
	createdAt: '2026-10-19T09:00:00Z',
	lastActivityAt: '2026-10-19T09:00:00Z'
};

describe('PostCard', () => {
	it('renders the AI label from aiLabel and names the author LuminaVault', async () => {
		const label = 'Written by AI — Daily Post (test wording)';
		render(PostCard, {
			post: {
				...base,
				author: { kind: 'ai' },
				isDailyPost: true,
				aiLabel: label
			},
			onReport: vi.fn(),
			onBlock: vi.fn()
		});

		await expect.element(page.getByTestId('ai-label')).toHaveTextContent(label);
		await expect.element(page.getByText('LuminaVault', { exact: true })).toBeVisible();
		await expect
			.element(page.getByRole('button', { name: 'Post actions' }))
			.not.toBeInTheDocument();
	});

	it("offers report and block on another member's post", async () => {
		const onReport = vi.fn();
		render(PostCard, { post: base, onReport, onBlock: vi.fn(), href: '/community/p1' });

		await expect.element(page.getByText('@ana')).toBeVisible();
		await expect.element(page.getByTestId('ai-label')).not.toBeInTheDocument();
		await page.getByRole('button', { name: 'Post actions' }).click();
		await page.getByRole('menuitem', { name: 'Report' }).click();
		expect(onReport).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }));
	});

	it('marks a pending post as awaiting review', async () => {
		render(PostCard, { post: { ...base, isOwn: true, status: 'pending' } });
		await expect.element(page.getByText('Awaiting review')).toBeVisible();
	});
});
