// Community board: the caller's status (`/v1/community/me`), cursor-paged
// lists of threads and replies, and the write calls.
//
// Everything takes its `ApiClient` through a getter so tests hand in a stub
// and the app hands in `session.api`, read at call time because the session
// replaces its client on sign-in.
//
// Every body goes out with `bodyEncoding: 'json'`. The client's default
// snake_cases keys, but the Community request DTOs have no CodingKeys and
// Hummingbird's default decoder does not convert — `display_name` or
// `profile_id` would fail to decode.

import type { ApiClient } from '#lib/api/client.js';
import type { NavFeature } from '#lib/navigation/sections.js';
import { session } from '#lib/stores/session.svelte.js';
import { teamsStore } from '#lib/teams/teams.svelte.js';
import { communityErrorMessage } from './errors.js';
import type {
	CommunityAdminAction,
	CommunityAdminQueueItem,
	CommunityBlockedProfile,
	CommunityMe,
	CommunityPost,
	CommunityPostPage,
	CommunityProfile,
	CommunityQueueFilter,
	CommunityReportReason
} from './types.js';

export type CommunityApi = Pick<ApiClient, 'request'>;
type ApiSource = () => CommunityApi;

const defaultApi: ApiSource = () => session.api;

export const PAGE_SIZE = 20;

// ─────────────────────────────── Status ───────────────────────────────

/**
 * What the composer area should show.
 *
 * - `hidden`: the board is off, or read-only.
 * - `setup`: posting is open but the member has no profile, or accepted an
 *   older version of the Guidelines. Posting opens the profile dialog.
 * - `suspended`: a moderator paused this member's posting.
 * - `ready`: show the composer.
 */
export type ComposerState = 'hidden' | 'setup' | 'suspended' | 'ready';

export function composerState(me: CommunityMe | null, nowMs: number = Date.now()): ComposerState {
	if (!me?.enabled || !me.postingEnabled) return 'hidden';
	if (!hasCurrentProfile(me)) return 'setup';
	const until = me.profile?.postingSuspendedUntil;
	if (until && Date.parse(until) > nowMs) return 'suspended';
	return 'ready';
}

export function hasCurrentProfile(me: CommunityMe | null): boolean {
	return !!me?.profile && me.profile.termsVersion >= me.termsVersionRequired;
}

export class CommunityStatus {
	me = $state<CommunityMe | null>(null);
	loading = $state(false);
	error = $state<string | null>(null);
	#inflight: Promise<void> | null = null;
	/** Whose status `me` is. A module singleton outlives a sign-out, so a new user re-reads. */
	#loadedFor: string | null = null;

	constructor(
		private readonly api: ApiSource = defaultApi,
		private readonly owner: () => string | null = () => session.userId
	) {}

	get enabled(): boolean {
		return this.me?.enabled === true;
	}

	get isModerator(): boolean {
		return this.me?.isModerator === true;
	}

	get composer(): ComposerState {
		return composerState(this.me);
	}

	/** Loads once; `force` re-reads (after a 403 that says the profile is stale). */
	load(force = false): Promise<void> {
		if (this.#inflight) return this.#inflight;
		if (this.me && !force && this.#loadedFor === this.owner()) return Promise.resolve();
		this.#loadedFor = this.owner();
		this.#inflight = this.#fetch().finally(() => (this.#inflight = null));
		return this.#inflight;
	}

	async #fetch(): Promise<void> {
		this.loading = true;
		this.error = null;
		try {
			this.me = await this.api().request<CommunityMe>('/v1/community/me');
		} catch (error) {
			this.error = communityErrorMessage(error, 'Community could not be loaded.');
		} finally {
			this.loading = false;
		}
	}

	/** Creates or updates the profile and records acceptance of the current Guidelines. */
	async saveProfile(input: { handle: string; displayName: string }): Promise<CommunityProfile> {
		const termsVersion = this.me?.termsVersionRequired ?? 1;
		const profile = await this.api().request<CommunityProfile>('/v1/community/profile', {
			method: 'PUT',
			bodyEncoding: 'json',
			body: {
				handle: input.handle.trim(),
				displayName: input.displayName.trim(),
				acceptTerms: true,
				termsVersion
			}
		});
		if (this.me) this.me = { ...this.me, profile };
		return profile;
	}

	reset(): void {
		this.me = null;
		this.error = null;
	}
}

export const communityStatus = new CommunityStatus();

/**
 * The switch every surface hands to `visibleNavGroups` / `allCommands`, so the
 * sidebar, the phone's More sheet and the command palette cannot disagree about
 * whether the board is on or whether Teams is worth showing.
 */
export function navFeatureOn(feature: NavFeature): boolean {
	switch (feature) {
		case 'teams':
			return teamsStore.inTeam;
		case 'community':
			return communityStatus.enabled;
	}
}

// ─────────────────────────────── Paging ───────────────────────────────

/**
 * One cursor-paged list: the board's threads, or one thread's replies.
 * Pages accumulate; a post that moved between pages (a thread bumped by new
 * activity while the reader scrolls) is kept once, where it was first seen.
 */
export class CommunityPager {
	items = $state<CommunityPost[]>([]);
	nextCursor = $state<string | null>(null);
	loading = $state(false);
	loadingMore = $state(false);
	loaded = $state(false);
	error = $state<string | null>(null);

	constructor(
		private readonly path: string,
		private readonly api: ApiSource = defaultApi,
		private readonly limit = PAGE_SIZE
	) {}

	get hasMore(): boolean {
		return this.nextCursor !== null;
	}

	async refresh(): Promise<void> {
		this.loading = true;
		this.error = null;
		try {
			const page = await this.#page(null);
			this.items = page.items;
			this.nextCursor = page.nextCursor ?? null;
			this.loaded = true;
		} catch (error) {
			this.error = communityErrorMessage(error, 'Posts could not be loaded.');
		} finally {
			this.loading = false;
		}
	}

	async loadMore(): Promise<void> {
		if (!this.nextCursor || this.loadingMore) return;
		this.loadingMore = true;
		this.error = null;
		try {
			const page = await this.#page(this.nextCursor);
			// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Local lookup, dropped after the filter.
			const seen = new Set(this.items.map((post) => post.id));
			this.items = [...this.items, ...page.items.filter((post) => !seen.has(post.id))];
			this.nextCursor = page.nextCursor ?? null;
		} catch (error) {
			this.error = communityErrorMessage(error, 'More posts could not be loaded.');
		} finally {
			this.loadingMore = false;
		}
	}

	#page(cursor: string | null): Promise<CommunityPostPage> {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Local query builder, stringified below and then dropped.
		const params = new URLSearchParams({ limit: String(this.limit) });
		if (cursor) params.set('cursor', cursor);
		return this.api().request<CommunityPostPage>(`${this.path}?${params.toString()}`);
	}

	prepend(post: CommunityPost): void {
		this.items = [post, ...this.items.filter((item) => item.id !== post.id)];
	}

	append(post: CommunityPost): void {
		this.items = [...this.items.filter((item) => item.id !== post.id), post];
	}

	remove(id: string): void {
		this.items = this.items.filter((item) => item.id !== id);
	}

	/** Drops every post by one member and returns the list before, for a rollback. */
	removeAuthor(profileId: string): CommunityPost[] {
		const before = this.items;
		this.items = before.filter((item) => item.author.profileId !== profileId);
		return before;
	}

	restore(items: CommunityPost[]): void {
		this.items = items;
	}
}

export function threadsPager(api: ApiSource = defaultApi): CommunityPager {
	return new CommunityPager('/v1/community/posts', api);
}

export function repliesPager(postID: string, api: ApiSource = defaultApi): CommunityPager {
	return new CommunityPager(`/v1/community/posts/${encodeURIComponent(postID)}/replies`, api);
}

// ─────────────────────────────── Calls ────────────────────────────────

/** Which actions a post offers its viewer. AI posts and the viewer's own are never reported or blocked. */
export function postActions(post: CommunityPost): {
	report: boolean;
	block: boolean;
	delete: boolean;
} {
	const someoneElse = !post.isOwn && post.author.kind === 'user';
	return {
		report: someoneElse,
		block: someoneElse && !!post.author.profileId,
		delete: post.isOwn
	};
}

/** Display name for a post's author. The AI is always "LuminaVault". */
export function authorName(post: CommunityPost): string {
	if (post.author.kind === 'ai') return 'LuminaVault';
	return post.author.displayName || post.author.handle || 'Member';
}

/** Today's Daily Post, or null when it is not out yet (the server answers 204). */
export async function fetchTodayDaily(
	api: CommunityApi = session.api
): Promise<CommunityPost | null> {
	// The client decodes an empty 204 body as `{}`.
	const post = await api.request<Partial<CommunityPost>>('/v1/community/daily/today');
	return post && typeof post.id === 'string' ? (post as CommunityPost) : null;
}

export function fetchPost(id: string, api: CommunityApi = session.api): Promise<CommunityPost> {
	return api.request<CommunityPost>(`/v1/community/posts/${encodeURIComponent(id)}`);
}

export function createThread(
	input: { title: string; body: string },
	api: CommunityApi = session.api
): Promise<CommunityPost> {
	return api.request<CommunityPost>('/v1/community/posts', {
		method: 'POST',
		bodyEncoding: 'json',
		body: { title: input.title.trim(), body: input.body.trim() }
	});
}

export function createReply(
	postID: string,
	body: string,
	api: CommunityApi = session.api
): Promise<CommunityPost> {
	return api.request<CommunityPost>(`/v1/community/posts/${encodeURIComponent(postID)}/replies`, {
		method: 'POST',
		bodyEncoding: 'json',
		body: { body: body.trim() }
	});
}

export async function deletePost(id: string, api: CommunityApi = session.api): Promise<void> {
	await api.request(`/v1/community/posts/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function reportPost(
	id: string,
	reason: CommunityReportReason,
	note: string,
	api: CommunityApi = session.api
): Promise<void> {
	await api.request(`/v1/community/posts/${encodeURIComponent(id)}/report`, {
		method: 'POST',
		bodyEncoding: 'json',
		body: { reason, note: note.trim() || null }
	});
}

/**
 * Blocks a member. Their posts leave every given list at once; if the server
 * refuses, the lists are put back and the error is rethrown.
 */
export async function blockAuthor(
	profileId: string,
	pagers: CommunityPager[],
	api: CommunityApi = session.api
): Promise<void> {
	const snapshots = pagers.map((pager) => pager.removeAuthor(profileId));
	try {
		await api.request('/v1/community/blocks', {
			method: 'POST',
			bodyEncoding: 'json',
			body: { profileId }
		});
	} catch (error) {
		pagers.forEach((pager, index) => pager.restore(snapshots[index]));
		throw error;
	}
}

export async function listBlocks(
	api: CommunityApi = session.api
): Promise<CommunityBlockedProfile[]> {
	const response = await api.request<{ items: CommunityBlockedProfile[] }>('/v1/community/blocks');
	return response.items;
}

export async function unblock(profileId: string, api: CommunityApi = session.api): Promise<void> {
	await api.request(`/v1/community/blocks/${encodeURIComponent(profileId)}`, { method: 'DELETE' });
}

// ─────────────────────────────── Moderation ───────────────────────────

export async function adminQueue(
	status: CommunityQueueFilter,
	api: CommunityApi = session.api
): Promise<CommunityAdminQueueItem[]> {
	const response = await api.request<{ items: CommunityAdminQueueItem[] }>(
		`/v1/community/admin/queue?status=${status}`
	);
	return response.items;
}

export async function adminDecide(
	postID: string,
	action: CommunityAdminAction,
	reason: string,
	api: CommunityApi = session.api
): Promise<void> {
	await api.request(`/v1/community/admin/posts/${encodeURIComponent(postID)}/decision`, {
		method: 'POST',
		bodyEncoding: 'json',
		body: { action, reason: reason.trim() || null }
	});
}

export async function adminSuspend(
	profileId: string,
	until: string | null,
	api: CommunityApi = session.api
): Promise<void> {
	await api.request(`/v1/community/admin/profiles/${encodeURIComponent(profileId)}/suspend`, {
		method: 'POST',
		bodyEncoding: 'json',
		body: { until }
	});
}
