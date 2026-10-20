// Wire types for the Community board, taken from the generated spec rather
// than restated. `npm run gen:api` regenerates them from the server's
// openapi.yaml (tag `Community`).

import type { components } from '#lib/types/generated/api.js';

type Schemas = components['schemas'];

export type CommunityMe = Schemas['CommunityMeDTO'];
export type CommunityProfile = Schemas['CommunityProfileDTO'];
export type CommunityPost = Schemas['CommunityPostDTO'];
export type CommunityAuthor = Schemas['CommunityAuthorDTO'];
export type CommunityPostPage = Schemas['CommunityPostPageDTO'];
export type CommunityProfileUpsert = Schemas['CommunityProfileUpsertRequest'];
export type CommunityReportReason = Schemas['CommunityReportRequest']['reason'];
export type CommunityBlockedProfile = Schemas['CommunityBlockedProfileDTO'];
export type CommunityAdminQueueItem = Schemas['CommunityAdminQueueItemDTO'];
export type CommunityAdminAction = Schemas['CommunityAdminDecisionRequest']['action'];
export type CommunityQueueFilter = 'all' | 'open' | 'pending' | 'hidden';

export const REPORT_REASONS: ReadonlyArray<{ value: CommunityReportReason; label: string }> = [
	{ value: 'spam', label: 'Spam' },
	{ value: 'harassment', label: 'Harassment or bullying' },
	{ value: 'hate', label: 'Hate speech' },
	{ value: 'sexual', label: 'Sexual content' },
	{ value: 'violence', label: 'Violence or threats' },
	{ value: 'self_harm', label: 'Self-harm' },
	{ value: 'misinformation', label: 'Misinformation' },
	{ value: 'other', label: 'Something else' }
];

/** The server's `handle` rule, so the form can say no before a round trip. */
export const HANDLE_PATTERN = /^[a-z0-9_]{3,20}$/;
