import type { components } from '#lib/types/generated/api.js';

type EdgeKind = components['schemas']['MemoryEdgeKindDTO'];

function withQuery(
	path: string,
	entries: Record<string, string | number | boolean | null | undefined>
): string {
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries(entries)) {
		if (value === null || value === undefined || value === '') continue;
		params.set(key, String(value));
	}
	const query = queryString(params);
	return query ? `${path}?${query}` : path;
}

/**
 * `params` as a query string the server reads as meant. URLSearchParams writes
 * a space as "+" (the form encoding); the server reads a query the way a URL
 * is read (Go `wire.QueryValue`), where "+" is a plus sign: a vault path
 * `My Note.md` arrived as `My+Note.md`, a 400, and a search for two words
 * found nothing. A real "+" is already `%2B` here, so every "+" left is a
 * space.
 */
export function queryString(params: URLSearchParams): string {
	return params.toString().replaceAll('+', '%20');
}

function encodePathSegment(value: string): string {
	return encodeURIComponent(value);
}

export const parityEndpoints = {
	news: {
		ticker(options: { limit?: number } = {}) {
			return withQuery('/v1/news/ticker', { limit: options.limit });
		}
	},
	brain: {
		graph(options: { limit?: number; includeWikiPages?: boolean; kinds?: EdgeKind[] } = {}) {
			return withQuery('/v1/memory/graph', {
				limit: options.limit,
				include_wiki_pages: options.includeWikiPages,
				kinds: options.kinds?.join(',')
			});
		}
	},
	vault: {
		/**
		 * `before`/`after` are the keyset cursor. The server pages on
		 * `created_at` rather than an offset, so a feed that grows while you
		 * read it does not shift rows under the cursor.
		 */
		files(
			options: {
				space?: string;
				unfiled?: boolean;
				q?: string;
				limit?: number;
				before?: string;
				after?: string;
			} = {}
		) {
			return withQuery('/v1/vault/files', options);
		},
		/**
		 * The path is a catch-all: "/" stays a separator and each segment is
		 * escaped on its own. The server decodes each segment once, so a space
		 * (`%20`) or an accent names the file; an encoded slash (`%2F`) inside a
		 * segment is a 400 there.
		 */
		file(path: string) {
			return `/v1/vault/files/${path.split('/').map(encodePathSegment).join('/')}`;
		},
		/**
		 * `PUT` target: new bytes over a file that already exists, at its own
		 * path and Space, at any depth (upload keeps only the base name).
		 */
		replace(path: string, options: { note?: boolean; processed?: boolean } = {}) {
			return withQuery(`/v1/vault/files/${path.split('/').map(encodePathSegment).join('/')}`, {
				processed: options.processed || undefined,
				note: options.note || undefined
			});
		},
		/** A note's wikilinks: what it links to, and which notes link to it. */
		links(vaultFileID: string) {
			return `/v1/vault/links/${encodePathSegment(vaultFileID)}`;
		},
		/** Deleted files that can still be restored, newest first. */
		trash() {
			return '/v1/vault/trash';
		},
		/** Puts a trashed file back; answers with the restored file. */
		trashRestore(id: string) {
			return `/v1/vault/trash/${encodePathSegment(id)}/restore`;
		},
		/** DELETE removes a trashed file for good. */
		trashItem(id: string) {
			return `/v1/vault/trash/${encodePathSegment(id)}`;
		},
		/** Backlog E4.3: the saved versions of one file, newest first. */
		history(path: string, options: { limit?: number; before?: string } = {}) {
			return withQuery('/v1/vault/history', { path, ...options });
		},
		/** The raw bytes of `path` at version `sha`. */
		version(sha: string, path: string) {
			return withQuery(`/v1/vault/versions/${encodePathSegment(sha)}`, { path });
		},
		/** POST: writes `path` back as it was at `sha`; answers with the file. */
		versionRestore(sha: string, path: string) {
			return withQuery(`/v1/vault/versions/${encodePathSegment(sha)}/restore`, { path });
		},
		/** POST: the daily note for `date` (default today in `tz`); 201 new, 200 existing. */
		daily(options: { date?: string; tz?: string } = {}) {
			return withQuery('/v1/vault/daily', options);
		},
		/** POST: writes the starter templates that are missing; never overwrites. */
		templatesSeed() {
			return '/v1/vault/templates/seed';
		},
		/** POST (JSON): a new note rendered from `templates/<template>`. */
		noteFromTemplate() {
			return '/v1/vault/notes/from-template';
		},
		/**
		 * Raw upload. `path` is a query param rather than a path segment here —
		 * the body is the file's bytes, so the destination cannot also be in the
		 * URL path. `space_id` files the capture into a Space in the same call.
		 *
		 * `note` marks a written note: the server then owns its recall memory
		 * inline (create-or-update, re-embedded in the same call) and answers
		 * with that memory's `memoryId`, which is what "Connects to N" asks
		 * about. iOS sends the same flag for its text captures.
		 *
		 * `processed` tells Sync & Learn to skip the file (its memory already
		 * exists). Sent only when asked for; see `markNoteProcessed`.
		 */
		upload(path: string, spaceID?: string, options: { note?: boolean; processed?: boolean } = {}) {
			return withQuery('/v1/vault/files', {
				path,
				space_id: spaceID,
				processed: options.processed || undefined,
				note: options.note || undefined
			});
		},
		/**
		 * Rename or relocate within the tenant root. Body is `{path, newPath}`;
		 * the server rejects an overwrite with 409 rather than clobbering.
		 * It moves the file, not its Space — `spaceId` is fixed at upload.
		 */
		move() {
			return '/v1/vault/files/move';
		},
		export() {
			return '/v1/vault/export';
		}
	},
	capture: {
		/**
		 * Link capture. Named for the iOS share-sheet extension that first used
		 * it, but it is the general link path: the server writes a placeholder
		 * note, returns 202 with the real vault path, and enriches the file
		 * afterwards on its own time.
		 */
		safari() {
			return '/v1/capture/safari';
		}
	},
	memories: {
		list(
			options: {
				limit?: number;
				offset?: number;
				reviewState?: string;
				healthFilter?: 'review-overdue' | 'pending' | 'unorganized' | 'unused';
				kind?: 'preference' | 'decision' | 'fact' | 'note';
				/** A Space slug, or `inbox` for unfiled memories. */
				space?: string;
			} = {}
		) {
			return withQuery('/v1/memory', options);
		},
		detail(id: string) {
			return `/v1/memory/${encodePathSegment(id)}`;
		},
		lineage(id: string) {
			return `/v1/memory/${encodePathSegment(id)}/lineage`;
		},
		provenance(id: string) {
			return `/v1/memory/${encodePathSegment(id)}/provenance`;
		},
		/**
		 * Memories close to this one in meaning, nearest first. An empty list
		 * is an answer — the server drops anything past its distance floor —
		 * not a failure.
		 */
		related(id: string, limit?: number) {
			return withQuery(`/v1/memory/${encodePathSegment(id)}/related`, { limit });
		},
		/**
		 * Marks a memory reviewed now. The optional `{ action }` body decides
		 * when it resurfaces: `kept` (also an empty body) clears any schedule,
		 * `soon` is 3 days out, `later` 30, `never` mutes it for good. The
		 * memory itself is never changed.
		 */
		review(id: string) {
			return `/v1/memory/${encodePathSegment(id)}/review`;
		},
		search() {
			return '/v1/memory/search';
		}
	},
	/**
	 * The user's last 7 or 30 local days. Days are cut in the user's own
	 * timezone on the server, so `start`/`end`/`daily[].date` are calendar
	 * dates, not instants.
	 */
	recap(range: '7d' | '30d' = '7d') {
		return withQuery('/v1/me/recap', { range });
	},
	/**
	 * A few memories worth another look today, in the server's lane order
	 * (due, then on-this-day, then fading). `limit` is 1–10; the server
	 * answers 400 for anything else, so it is clamped here rather than sent.
	 */
	resurface(limit?: number) {
		return withQuery('/v1/me/resurface', {
			limit: limit === undefined ? undefined : Math.min(10, Math.max(1, Math.trunc(limit)))
		});
	},
	/**
	 * "What I learned this week": proposed SOUL.md changes and new
	 * preference/decision memories waiting for a yes or no. `since` is an ISO
	 * 8601 instant; left out, the server takes the last seven days. It answers
	 * 400 for a future date or one more than 90 days back.
	 */
	learned(since?: Date | string) {
		return withQuery('/v1/me/learned', {
			since: since instanceof Date ? since.toISOString() : since
		});
	},
	brief: {
		/**
		 * The daily brief for a local day (`yyyy-MM-dd`). Left out, the server
		 * takes today in the user's own timezone. No brief is `{ brief: null }`,
		 * not a 404.
		 */
		get(date?: string) {
			return withQuery('/v1/me/brief', { date });
		},
		/** 👍 / 👎 / dismiss on one card. A second reaction replaces the first. */
		feedback(briefId: string, cardId: string) {
			return `/v1/me/brief/${encodePathSegment(briefId)}/cards/${encodePathSegment(cardId)}/feedback`;
		}
	},
	commitments: {
		/** Open ones due first, then oldest; closed ones most recently closed first. */
		list(state: 'open' | 'done' | 'dropped' | 'all' = 'open') {
			return withQuery('/v1/me/commitments', { state });
		},
		/** `PATCH { state }`. Reopening into a duplicate open commitment is a 409. */
		update(id: string) {
			return `/v1/me/commitments/${encodePathSegment(id)}`;
		}
	},
	calendar: {
		/**
		 * Non-cancelled events ending at or after now, soonest first, from the
		 * server's sync cache. `limit` is 1–50 (the server's default is 50).
		 */
		events(options: { limit?: number } = {}) {
			return withQuery('/v1/calendar/events', {
				limit:
					options.limit === undefined
						? undefined
						: Math.min(50, Math.max(1, Math.trunc(options.limit)))
			});
		},
		/**
		 * One meeting's pre-meeting brief. Costs an embedding when no push went
		 * out for the event, and is rate limited — fetch once per event.
		 */
		brief(eventId: string) {
			return `/v1/calendar/events/${encodePathSegment(eventId)}/brief`;
		}
	},
	improvement: {
		/** Keep (`approve`) or forget (`reject`) one proposed self-improvement change. */
		decideChange(id: string, decision: 'approve' | 'reject') {
			return `/v1/me/improvement/changes/${encodePathSegment(id)}/${decision}`;
		}
	},
	today: {
		snapshot() {
			return '/v1/me/today';
		},
		outputs(options: { since?: string; limit?: number } = {}) {
			return withQuery('/v1/skills/outputs', options);
		}
	},
	work: {
		tasks(options: { limit?: number } = {}) {
			return withQuery('/v1/tasks', options);
		},
		projects(options: { limit?: number } = {}) {
			return withQuery('/v1/projects', options);
		},
		reminders(options: { limit?: number } = {}) {
			return withQuery('/v1/reminders', options);
		},
		todos(options: { limit?: number } = {}) {
			return withQuery('/v1/todos', options);
		},
		todo(id: string) {
			return `/v1/todos/${encodePathSegment(id)}`;
		},
		sessions(options: { limit?: number } = {}) {
			return withQuery('/v1/sessions', options);
		}
	},
	insights: {
		list(options: { limit?: number; section?: string } = {}) {
			return withQuery('/v1/insights', options);
		},
		latestSynthesis() {
			return '/v1/insights/synthesis/latest';
		},
		dismiss(id: string) {
			return `/v1/insights/${encodePathSegment(id)}/dismiss`;
		}
	},
	/** Year or month in review. `month` is sent only for a month. */
	periodRecap(request: { period: 'year' | 'month'; year: number; month?: number }) {
		return withQuery('/v1/me/recap/period', {
			period: request.period,
			year: request.year,
			month: request.period === 'month' ? request.month : undefined
		});
	},
	analytics: {
		overview(range: '7d' | '30d' | '90d' = '30d', scope: 'personal' | 'active' = 'active') {
			return withQuery('/v1/analytics/overview', { range, scope });
		},
		models(range: '7d' | '30d' | '90d' = '30d', scope: 'personal' | 'active' = 'active') {
			return withQuery('/v1/analytics/models', { range, scope });
		},
		team(range: '7d' | '30d' | '90d' = '30d') {
			return withQuery('/v1/analytics/team', { range });
		},
		events() {
			return '/v1/analytics/events';
		},
		recommendations() {
			return '/v1/analytics/recommendations';
		}
	},
	agent: {
		skills() {
			return '/v1/skills';
		},
		skillRuns(name: string, options: { limit?: number } = {}) {
			return withQuery(`/v1/skills/${encodePathSegment(name)}/runs`, options);
		},
		skillRun(name: string) {
			return `/v1/skills/${encodePathSegment(name)}/run`;
		},
		memos() {
			return '/v1/memos';
		},
		soul() {
			return '/v1/soul';
		}
	},
	settings: {
		appleConsent() {
			return '/v1/apple/consent';
		},
		notifications() {
			return '/v1/me/apns-categories';
		}
	},
	system: {
		achievements() {
			return '/v1/achievements';
		},
		health(options: { type?: string; limit?: number } = {}) {
			return withQuery('/v1/health', options);
		},
		healthDaily(options: { type?: string; days?: number } = {}) {
			return withQuery('/v1/health/daily', options);
		},
		pluginsCatalog(options: { category?: string } = {}) {
			return withQuery('/v1/plugins/catalog', options);
		},
		pluginInstalls() {
			return '/v1/plugins/installs';
		}
	},
	imports: {
		create() {
			return '/v1/import';
		},
		bookmarks() {
			return '/v1/import/bookmarks';
		},
		/** Markdown into one Space per request (Obsidian vault import). */
		vaultBulk() {
			return '/v1/import/vault-bulk';
		},
		status(id: string) {
			return `/v1/import/${encodePathSegment(id)}`;
		},
		categorize(id: string) {
			return `/v1/import/${encodePathSegment(id)}/categorize`;
		},
		approve(id: string) {
			return `/v1/import/${encodePathSegment(id)}/approve`;
		}
	},
	vision: {
		/** Limit is omitted rather than defaulted here — the server owns that. */
		search(limit?: number) {
			return withQuery('/v1/vision/search', { limit });
		}
	},
	voice: {
		transcribe() {
			return '/v1/transcribe';
		},
		tts() {
			return '/v1/tts';
		}
	},
	ingestions: {
		list() {
			return '/v1/ingestions';
		},
		create() {
			return '/v1/ingestions';
		},
		detail(batchID: string) {
			return `/v1/ingestions/${encodePathSegment(batchID)}`;
		},
		events(batchID: string) {
			return `/v1/ingestions/${encodePathSegment(batchID)}/events`;
		},
		chunk(batchID: string, itemID: string, index: number) {
			return `/v1/ingestions/${encodePathSegment(batchID)}/items/${encodePathSegment(itemID)}/chunks/${index}`;
		},
		complete(batchID: string, itemID: string) {
			return `/v1/ingestions/${encodePathSegment(batchID)}/items/${encodePathSegment(itemID)}/complete`;
		},
		retry(batchID: string, itemID: string) {
			return `/v1/ingestions/${encodePathSegment(batchID)}/items/${encodePathSegment(itemID)}/retry`;
		},
		cancel(batchID: string, itemID: string) {
			return `/v1/ingestions/${encodePathSegment(batchID)}/items/${encodePathSegment(itemID)}`;
		}
	}
} as const;
