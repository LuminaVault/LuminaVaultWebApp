import { describe, expect, it, vi } from 'vitest';
import { APIError } from '#lib/api/errors.js';

vi.mock('#lib/stores/session.svelte.js', () => ({ session: { api: { request: vi.fn() } } }));

const {
	CommunityPager,
	CommunityStatus,
	blockAuthor,
	composerState,
	fetchTodayDaily,
	postActions,
	authorName
} = await import('./community.svelte.js');
const { communityErrorCode, communityErrorMessage, GUIDELINES_REJECTION, needsProfileSetup } =
	await import('./errors.js');

import type { CommunityMe, CommunityPost } from './types.js';

function post(id: string, overrides: Partial<CommunityPost> = {}): CommunityPost {
	return {
		id,
		title: `Thread ${id}`,
		body: 'Hello',
		author: { kind: 'user', profileId: 'p-1', handle: 'ana', displayName: 'Ana' },
		isDailyPost: false,
		status: 'visible',
		replyCount: 0,
		reactionCount: 0,
		viewerReacted: false,
		isOwn: false,
		createdAt: '2026-10-19T09:00:00Z',
		lastActivityAt: '2026-10-19T09:00:00Z',
		...overrides
	};
}

function me(overrides: Partial<CommunityMe> = {}): CommunityMe {
	return {
		enabled: true,
		postingEnabled: true,
		termsVersionRequired: 2,
		isModerator: false,
		profile: {
			id: 'p-me',
			handle: 'me',
			displayName: 'Me',
			termsVersion: 2,
			termsAcceptedAt: '2026-10-01T00:00:00Z'
		},
		...overrides
	};
}

function httpError(status: number, message: string) {
	return APIError.httpError(
		status,
		new TextEncoder().encode(JSON.stringify({ error: { message } }))
	);
}

describe('CommunityPager', () => {
	it('accumulates pages through the cursor and stops when it runs out', async () => {
		const request = vi.fn(async (path: string) => {
			if (!path.includes('cursor=')) return { items: [post('a'), post('b')], nextCursor: 'c1' };
			if (path.includes('cursor=c1')) return { items: [post('b'), post('c')], nextCursor: 'c2' };
			return { items: [post('d')], nextCursor: null };
		});
		const pager = new CommunityPager('/v1/community/posts', () => ({ request }) as never);

		await pager.refresh();
		expect(pager.items.map((item) => item.id)).toEqual(['a', 'b']);
		expect(pager.hasMore).toBe(true);
		expect(request).toHaveBeenLastCalledWith('/v1/community/posts?limit=20');

		await pager.loadMore();
		// `b` was bumped across the page boundary; it is kept once, where first seen.
		expect(pager.items.map((item) => item.id)).toEqual(['a', 'b', 'c']);
		expect(request).toHaveBeenLastCalledWith('/v1/community/posts?limit=20&cursor=c1');

		await pager.loadMore();
		expect(pager.items.map((item) => item.id)).toEqual(['a', 'b', 'c', 'd']);
		expect(pager.hasMore).toBe(false);

		await pager.loadMore();
		expect(request).toHaveBeenCalledTimes(3);
	});

	it('keeps what it has when a later page fails', async () => {
		const request = vi
			.fn()
			.mockResolvedValueOnce({ items: [post('a')], nextCursor: 'c1' })
			.mockRejectedValueOnce(APIError.networkFailure(new Error('offline')));
		const pager = new CommunityPager('/v1/community/posts', () => ({ request }) as never);

		await pager.refresh();
		await pager.loadMore();
		expect(pager.items.map((item) => item.id)).toEqual(['a']);
		expect(pager.hasMore).toBe(true);
		expect(pager.error).toBe('offline');
	});
});

describe('blockAuthor', () => {
	it("removes the author's posts from every list before the server answers", async () => {
		let release!: () => void;
		const request = vi.fn(
			() =>
				new Promise<void>((resolve) => {
					release = resolve;
				})
		);
		const threads = new CommunityPager('/x', () => ({ request }) as never);
		const replies = new CommunityPager('/y', () => ({ request }) as never);
		const other = { kind: 'user' as const, profileId: 'p-2', handle: 'bo', displayName: 'Bo' };
		threads.restore([post('a'), post('b', { author: other }), post('c')]);
		replies.restore([post('r1', { author: other }), post('r2')]);

		const pending = blockAuthor('p-1', [threads, replies], { request } as never);

		expect(threads.items.map((item) => item.id)).toEqual(['b']);
		expect(replies.items.map((item) => item.id)).toEqual(['r1']);
		expect(request).toHaveBeenCalledWith('/v1/community/blocks', {
			method: 'POST',
			bodyEncoding: 'json',
			body: { profileId: 'p-1' }
		});
		release();
		await pending;
		expect(threads.items.map((item) => item.id)).toEqual(['b']);
	});

	it('puts the posts back when the block fails', async () => {
		const request = vi.fn().mockRejectedValue(httpError(404, 'profile_not_found'));
		const threads = new CommunityPager('/x', () => ({ request }) as never);
		threads.restore([post('a'), post('b')]);

		await expect(blockAuthor('p-1', [threads], { request } as never)).rejects.toBeTruthy();
		expect(threads.items.map((item) => item.id)).toEqual(['a', 'b']);
	});
});

describe('composerState', () => {
	it('asks for profile setup when the member has no profile', () => {
		expect(composerState(me({ profile: null }))).toBe('setup');
	});

	it('asks again when the accepted Guidelines are older than required', () => {
		const stale = me();
		stale.profile!.termsVersion = 1;
		expect(composerState(stale)).toBe('setup');
	});

	it('shows the composer once a current profile exists', () => {
		expect(composerState(me())).toBe('ready');
	});

	it('hides it when the board is off or read-only', () => {
		expect(composerState(null)).toBe('hidden');
		expect(composerState(me({ enabled: false }))).toBe('hidden');
		expect(composerState(me({ postingEnabled: false }))).toBe('hidden');
	});

	it('reports a suspension that is still running', () => {
		const suspended = me();
		suspended.profile!.postingSuspendedUntil = '2026-10-21T00:00:00Z';
		expect(composerState(suspended, Date.parse('2026-10-20T00:00:00Z'))).toBe('suspended');
		expect(composerState(suspended, Date.parse('2026-10-22T00:00:00Z'))).toBe('ready');
	});
});

describe('CommunityStatus.saveProfile', () => {
	it('accepts the required Guidelines version and stores the profile', async () => {
		const profile = me().profile!;
		const request = vi
			.fn()
			.mockResolvedValueOnce(me({ profile: null, termsVersionRequired: 3 }))
			.mockResolvedValueOnce(profile);
		const status = new CommunityStatus(() => ({ request }) as never);
		await status.load();
		expect(status.composer).toBe('setup');

		await status.saveProfile({ handle: ' ana_b ', displayName: ' Ana ' });

		expect(request).toHaveBeenLastCalledWith('/v1/community/profile', {
			method: 'PUT',
			bodyEncoding: 'json',
			body: { handle: 'ana_b', displayName: 'Ana', acceptTerms: true, termsVersion: 3 }
		});
		expect(status.me?.profile).toEqual(profile);
	});
});

describe('fetchTodayDaily', () => {
	it('returns null for the 204 the server sends before publishing', async () => {
		// The client decodes an empty body as `{}`.
		const request = vi.fn().mockResolvedValue({});
		expect(await fetchTodayDaily({ request } as never)).toBeNull();
	});

	it('returns the post once it is out', async () => {
		const daily = post('d', { author: { kind: 'ai' }, isDailyPost: true, aiLabel: 'AI · Daily' });
		const request = vi.fn().mockResolvedValue(daily);
		expect(await fetchTodayDaily({ request } as never)).toEqual(daily);
	});
});

describe('postActions', () => {
	it('never offers report or block on AI posts or your own', () => {
		expect(postActions(post('a', { author: { kind: 'ai' } }))).toEqual({
			report: false,
			block: false,
			delete: false
		});
		expect(postActions(post('a', { isOwn: true }))).toEqual({
			report: false,
			block: false,
			delete: true
		});
		expect(postActions(post('a'))).toEqual({ report: true, block: true, delete: false });
	});

	it('cannot block an author without a profile id', () => {
		const anonymous = post('a', { author: { kind: 'user', handle: 'x' } });
		expect(postActions(anonymous)).toEqual({ report: true, block: false, delete: false });
	});

	it('names the AI author LuminaVault', () => {
		expect(authorName(post('a', { author: { kind: 'ai' } }))).toBe('LuminaVault');
		expect(authorName(post('a'))).toBe('Ana');
	});
});

describe('community errors', () => {
	it('maps a moderation rejection to the Guidelines message, whatever the category', () => {
		const error = httpError(422, 'moderation_rejected:harassment');
		expect(communityErrorCode(error)).toBe('moderation_rejected:harassment');
		expect(communityErrorMessage(error)).toBe(GUIDELINES_REJECTION);
		expect(communityErrorMessage(httpError(422, 'moderation_rejected:self_harm'))).toBe(
			GUIDELINES_REJECTION
		);
	});

	it('maps the profile and posting codes', () => {
		expect(communityErrorMessage(httpError(409, 'handle_taken'))).toMatch(/already taken/);
		expect(communityErrorMessage(httpError(503, 'community_posting_disabled'))).toMatch(/paused/);
		expect(communityErrorMessage(APIError.rateLimited(null))).toMatch(/today's posting limit/);
		expect(needsProfileSetup(httpError(403, 'community_profile_required'))).toBe(true);
		expect(needsProfileSetup(httpError(403, 'posting_suspended'))).toBe(false);
	});

	it('falls back when the body carries no code', () => {
		const error = APIError.httpError(500, new Uint8Array());
		expect(communityErrorMessage(error, 'Could not post.')).toBe('Could not post.');
	});
});
