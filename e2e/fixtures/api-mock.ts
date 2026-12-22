/**
 * A strict, offline stand-in for LuminaVaultServer.
 *
 * The app's auth is entirely client-side (`src/routes/(app)/+layout.svelte`
 * bootstraps the session in `onMount`), so a signed-in e2e run needs two
 * things and nothing else:
 *
 *  1. a refresh token in `localStorage` under `lv_refresh_token`, which is
 *     what `SessionStore.bootstrap()` looks for (see
 *     `src/lib/stores/session.svelte.ts`), and
 *  2. an API that answers `POST /v1/auth/refresh` and `GET /v1/auth/me`.
 *
 * The API is redirected at the app's own origin through the shipped
 * `lv.apiBaseUrl` localStorage override (`src/lib/settings/api-base-url.ts`),
 * which keeps every call same-origin and out of CORS. `isApiOnline()` in
 * `src/lib/dashboard/health.ts` deliberately ignores that override and probes
 * `PUBLIC_API_BASE_URL` directly, so the interceptor also covers that origin.
 *
 * Strictness is the point. Anything not in the table below is recorded and
 * answered with 501, so a page that quietly grew a new fetch fails the suite
 * instead of rendering a half-empty screen that still "passes".
 */

import type { Page, Request as PlaywrightRequest, Route } from '@playwright/test';
import * as p from './payloads';

export interface RecordedCall {
	method: string;
	path: string;
	search: string;
	/** The JSON body, camelCased like a responder's `body` (empty for none). */
	body: Record<string, unknown>;
	/** Request headers, names lowercased (Playwright's form). */
	headers: Record<string, string>;
}

/**
 * `body` is the request payload with the wire's snake_case mapped back to
 * camelCase, which is what the server's decoder sees: `ApiClient` sends
 * `encodeHvJson` by default (`src/lib/api/json-keys.ts`), so a PATCH of
 * `{ guidedStartDismissed: true }` arrives on the socket as
 * `{"guided_start_dismissed": true}`. A responder that read the raw keys would
 * silently never match.
 *
 * `mock` is the `ApiMock` instance, so a route can answer out of per-test
 * mutable state instead of a frozen literal.
 *
 * `vaultId` is the `X-Vault-ID` header `ApiClient` puts on every authenticated
 * request. Most of this table ignores it; `/v1/onboarding` must not, because it
 * is genuinely scoped by it on the server and the guided-start card's whole
 * behaviour on a vault switch depends on that.
 */
type Responder = (ctx: {
	params: Record<string, string>;
	url: URL;
	body: Record<string, unknown>;
	vaultId: string | null;
	mock: ApiMock;
}) => unknown;
/**
 * A fixed answer, or a `Responder` that works one out from the request.
 * Spelled as a union, not `unknown`, so a function written in the table is
 * read as a `Responder` and its `url`, `params` and `body` are typed.
 */
type Fixed = object | string | number | boolean | null;
type Entry = Responder | Fixed;

const json = (value: Fixed): Entry => value;

const STATUS = Symbol('status');
interface StatusPayload {
	[STATUS]: number;
	body: unknown;
}

/** A payload that answers with `status` instead of 200 — for 4xx/5xx specs. */
export function withStatus(status: number, body: unknown = {}): StatusPayload {
	return { [STATUS]: status, body };
}

function isStatusPayload(value: unknown): value is StatusPayload {
	return typeof value === 'object' && value !== null && STATUS in value;
}

const TEXT = Symbol('text');
interface TextPayload {
	[TEXT]: string;
}

/** A plain-text body (a note's raw bytes) instead of JSON. */
export function withText(text: string): TextPayload {
	return { [TEXT]: text };
}

function isTextPayload(value: unknown): value is TextPayload {
	return typeof value === 'object' && value !== null && TEXT in value;
}

const BYTES = Symbol('bytes');
interface BytesPayload {
	[BYTES]: Buffer;
	contentType: string;
}

/** A file's raw bytes: an image in the vault. */
export function withBytes(bytes: Buffer, contentType: string): BytesPayload {
	return { [BYTES]: bytes, contentType };
}

function isBytesPayload(value: unknown): value is BytesPayload {
	return typeof value === 'object' && value !== null && BYTES in value;
}

/**
 * `METHOD /path` → payload. `:name` matches exactly one path segment.
 * Query strings never take part in matching — pages append `?limit=…` and
 * `?range=…` freely and the payload does not depend on it.
 */
const ROUTES: Record<string, Entry> = {
	/* auth + session bootstrap */
	'POST /v1/auth/refresh': json(p.authResponse),
	'POST /v1/auth/login': json(p.authResponse),
	// A brand-new account: signed in, but `vault_initialized` is false until
	// `POST /v1/vault/create` — which is what `register.e2e.ts` walks through.
	'POST /v1/auth/register': json({ ...p.authResponse, vaultInitialized: false }),
	// Fire-and-forget after registering; 204 in production, `{}` is fine here.
	'POST /v1/auth/email/send-verify': json({}),
	// `/login` mounts the app-pairing tab eagerly (`PairingPanel` starts a
	// pairing on mount) even while the Email tab is showing. A responder, not a
	// literal: `expiresAt` must be relative to the request. Computed once at
	// module load it lapsed in CI, where the build plus the specs before
	// web-signin run past five minutes, so the panel opened already expired.
	'POST /v1/auth/pairing/start': () => ({
		pairingId: '00000000-0000-4000-8000-00000000pa1r',
		code: '123456',
		expiresAt: Date.now() + 5 * 60_000
	}),
	'GET /v1/auth/pairing/:pairingID': json({ approved: false }),
	'POST /v1/auth/logout': json({}),
	'GET /v1/auth/me': json(p.meResponse),
	/*
	 * Onboarding is the one stateful pair in this table: the guided-start card
	 * dismisses by PATCHing and then re-reads, so a frozen GET would show the
	 * card coming straight back. Both sides go through `mock.onboarding`.
	 */
	'GET /v1/onboarding': ({ mock, vaultId }) => mock.onboardingFor(vaultId),
	'PATCH /v1/onboarding': ({ mock, body, vaultId }) => mock.patchOnboarding(body, vaultId),
	'GET /v1/auth/me/billing': json(p.billingResponse),
	'DELETE /v1/account': withStatus(204),
	'GET /v1/vault/status': json(p.vaultStatus),
	'POST /v1/vault/create': json(p.vaultStatus),

	/* shell */
	'GET /v1/teams': json(p.teams),
	'GET /v1/vaults': json(p.vaults),
	'GET /v1/vaults/:vaultID/members': json(p.vaultMembers),
	'GET /v1/vaults/:vaultID/activity': json(p.vaultActivity),
	'GET /v1/teams/:teamID/invitations': json([]),
	// The shell reads this on boot to decide whether Community is in the nav.
	'GET /v1/community/me': json(p.communityMe),
	'GET /v1/community/posts': json(p.communityThreads),
	'GET /v1/community/daily/today': json(p.communityDaily),

	/* /home */
	'GET /v1/dashboard/stats': json(p.dashboardStats),
	'GET /v1/dashboard/profile': json(p.dashboardProfile),
	'GET /v1/dashboard/home': json(p.homeSummary),
	'GET /v1/dashboard/activity': json(p.activityFeed),
	'GET /v1/analytics/usage-summary': json(p.usageSummary),
	'GET /v1/analytics/retrieval-health': json(p.retrievalHealth),
	// The glance strip under the composer: `/v1/dashboard/home` above and
	// `/v1/me/today` below feed its tiles, these two its action row.
	'GET /v1/memory-compile/pending': json(p.memoryCompilePending),
	// The breaking-news strip below the glance row. 404 is the honest default:
	// this tenant has never installed the news-ticker plugin, which is exactly
	// what the strip reads as "render nothing". A tenant that has installed it
	// is not covered here yet.
	'GET /v1/news/ticker': withStatus(404, { error: 'plugin_not_installed' }),
	'POST /v1/memory-compile': json(p.memoryCompiled),

	/* /today + tabs */
	'GET /v1/me/today': json(p.meToday),
	// "Your week" on /home reads 7 days; the recap dialog's other tab, 30.
	'GET /v1/me/recap': ({ url }) =>
		url.searchParams.get('range') === '30d' ? p.recapMonth : p.recapWeek,
	'GET /v1/me/recap/period': json(p.periodRecap),
	// "To revisit": three on the Home card, ten on /today, and the Home
	// glance tile's count. Sliced to `limit` the way the server caps it.
	'GET /v1/me/resurface': ({ url }) => ({
		items: p.resurfaceItems.slice(0, Number(url.searchParams.get('limit') ?? 3))
	}),
	// "What I learned this week": the /today section and the Home row's count.
	// Keep/forget go through `PATCH /v1/memory/:id` (above, under /memories)
	// and the self-improvement change endpoints (under /settings).
	'GET /v1/me/learned': json(p.learnedDigest),
	// The daily brief: the first /today tab and the morning Home row.
	'GET /v1/me/brief': json({ brief: p.brief }),
	'POST /v1/me/brief/:briefId/cards/:cardId/feedback': withStatus(204),
	// Commitments: the open-loops card reads `open`; "See all" any state.
	'GET /v1/me/commitments': ({ url }) => ({
		items: p.commitmentsFor(url.searchParams.get('state'))
	}),
	// "Next meeting" on /today and the `?meeting=<id>` dialog. The honest
	// default is an account with no synced calendar: no events, so no card and
	// no brief request. `meeting-brief.e2e.ts` overrides the list; the brief
	// answers for the fixture meeting and 404s for anything else, as the
	// server does for an unknown or another tenant's event.
	'GET /v1/calendar/events': json({ events: [] }),
	'GET /v1/calendar/events/:id/brief': ({ params }) =>
		params.id === p.MEETING_ID ? p.meetingBrief() : withStatus(404, { error: 'event not found' }),
	'PATCH /v1/me/commitments/:id': ({ params, body }) => p.commitmentPatched(params.id, body.state),
	'GET /v1/skills/outputs': json(p.skillOutputs),
	'GET /v1/achievements': json({ achievements: p.achievements }),
	'GET /v1/achievements/recent': json({ unlocks: [p.achievements[0]] }),
	'GET /v1/health': json(p.healthEvents),
	'GET /v1/health/daily': json(p.healthDaily),

	/* /insights */
	'GET /v1/insights': json({ insights: p.insights }),
	'GET /v1/insights/synthesis/latest': json(p.insights[0]),
	'POST /v1/insights/:id/dismiss': json({}),

	/* /brain */
	// Honours `links`, `vaults`, `focus` and `depth` the way the server does, so
	// a spec can see what each refetch asked for in what comes back. A focus
	// the graph does not know is a 404.
	'GET /v1/brain/graph': ({ url }) =>
		p.brainGraphFor(url) ?? withStatus(404, { error: 'not found' }),
	// The reasoning panel. The answer stream is SSE, so specs that ask a
	// question route `/v1/knowledge/reason/stream` themselves.
	'POST /v1/knowledge/connections/explain': json(p.brainExplanation),
	'POST /v1/knowledge/edges/:id/confirm': ({ params }) => ({ id: params.id, state: 'confirmed' }),
	'POST /v1/knowledge/edges/:id/dismiss': ({ params }) => ({ id: params.id, state: 'dismissed' }),

	/* /memories */
	'GET /v1/memory': json(p.memoryList),
	'POST /v1/memory/search': json(p.memorySearch),
	'GET /v1/memory/:id': json(p.memories[0]),
	'GET /v1/memory/:id/lineage': json(p.memoryLineage),
	'GET /v1/memory/:id/provenance': json(p.memoryProvenance),
	// "Connects to N" after a save, and the Related list on /memories.
	'GET /v1/memory/:id/related': json(p.memoryRelated),
	// Editing and moderating a single memory.
	'PATCH /v1/memory/:id': json(p.memoryPatched),
	// Keep / Soon / Later / Never, from Home, /today and the detail pane.
	'POST /v1/memory/:id/review': ({ params, body }) => p.memoryReviewed(params.id, body.action),
	'DELETE /v1/memory/:id': withStatus(204),

	/* /artifacts */
	'GET /v1/hermes/artifacts': json(p.hermesArtifacts),

	/* /spaces */
	'GET /v1/spaces': json({ spaces: p.spaces }),
	'GET /v1/spaces/:id': json(p.spaces[0]),

	/* /vault */
	'GET /v1/vault/files': json(p.vaultFiles),
	'GET /v1/vault/files/:path*': json({ content: p.vaultFileBody }),
	// The reader's "Linked from / Links to" panel.
	'GET /v1/vault/links/:id': json(p.vaultLinks),
	// Quick capture writes a note straight here, raw-body.
	'POST /v1/vault/files': json(p.vaultUpload),
	// Editor saves: new bytes over an existing file, in place.
	'PUT /v1/vault/files/:path*': json(p.vaultUpload),
	// Echoes every file as imported at a lowercased path, one Space per request,
	// the shape the Obsidian importer reads. `vault-import.e2e.ts` overrides it
	// to report conflicts.
	'POST /v1/import/vault-bulk': ({ body }) => {
		const slug = String(body.space)
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-');
		const files = (body.files as { path: string }[]).map((file) => ({
			path: file.path,
			savedPath: `${slug}/${file.path.toLowerCase().replace(/[^a-z0-9./]+/g, '-')}`,
			status: 'imported'
		}));
		return {
			spaceID: `00000000-0000-4000-8000-${slug
				.padEnd(12, '0')
				.slice(0, 12)
				.replace(/[^0-9a-f]/g, 'a')}`,
			spaceSlug: slug,
			imported: files.length,
			skipped: 0,
			failed: 0,
			files
		};
	},
	// Rename is a move; the server answers with the row at its new path.
	'POST /v1/vault/files/move': json(p.vaultFileMoved),
	'DELETE /v1/vault/files/:path*': json({}),
	'GET /v1/vault/trash': json(p.vaultTrash),
	'POST /v1/vault/trash/:id/restore': json(p.vaultTrashRestored),
	'DELETE /v1/vault/trash/:id': withStatus(204),
	// Backlog E4.3/E4.4: no history until a spec overrides it.
	'GET /v1/vault/history': json({ versions: [] }),
	// Backlog E8.4: properties are off (404) until a spec overrides it.
	'GET /v1/vault/property-types': withStatus(404, { error: { message: 'Not Found' } }),
	// Backlog E6.3: daily note, starter templates, note from a template.
	'POST /v1/vault/daily': withStatus(201, {
		id: 'daily-1',
		path: 'daily/2026-11-16.md',
		contentType: 'text/markdown',
		sizeBytes: 32,
		createdAt: '2026-11-16T08:00:00Z'
	}),
	'POST /v1/vault/templates/seed': json({ spaceId: 'space-templates', created: [] }),
	'POST /v1/vault/notes/from-template': withStatus(201, {
		id: 'note-from-template',
		path: 'inbox/Weekly-sync.md',
		contentType: 'text/markdown',
		sizeBytes: 64,
		createdAt: '2026-11-16T08:00:00Z'
	}),
	// 202, like the real thing: the path is allocated, the page is not fetched yet.
	'POST /v1/capture/safari': withStatus(202, p.captureSafari),

	/* /memos */
	'GET /v1/memos': json({ memos: p.memos }),
	'POST /v1/memos': json(p.memoGenerated),

	/* /import */
	'GET /v1/me/hermes/capabilities': json(p.hermesCapabilities),
	'GET /v1/ingestions': json(p.ingestionBatches),
	// …and a captured link goes here instead, to be fetched server-side.
	'POST /v1/ingestions': json(p.ingestionBatchCreated),

	/* /chat */
	'GET /v1/chat/inbox': json(p.chatInbox),
	'GET /v1/me/suggestions': json(p.chatSuggestions),
	// Every cloud turn is classified for a standing task in the background.
	// Most turns are not one; `muse-proactive.e2e.ts` overrides this.
	'POST /v1/jobs/detect': json({ isJob: false }),

	/* /studio */
	'GET /v1/workflow-templates': json(p.workflowTemplates),
	'GET /v1/workflows/limits': json(p.workflowLimits),
	'GET /v1/workflows': json(p.workflows),
	'GET /v1/workflows/runs': json(p.workflowRuns),
	'GET /v1/workflows/approvals': json(p.workflowApprovals),

	/* /tasks */
	'GET /v1/tasks': json({ tasks: p.tasks }),
	'GET /v1/todos': json(p.todos),
	'POST /v1/todos': ({ body }) => ({ ...p.todos.todos[0], ...body, id: 'todo-new', done: false }),
	'PATCH /v1/todos/:id': ({ params, body }) => ({
		...p.todos.todos.find((todo) => todo.id === params.id),
		...body
	}),
	'DELETE /v1/todos/:id': withStatus(204),
	'GET /v1/projects': json(p.projects),
	'GET /v1/reminders': json(p.reminders),
	'GET /v1/sessions': json(p.sessions),

	// Visual search: image in, nearest memories out.
	'POST /v1/vision/search': json(p.visionSearch),

	// Voice input in the chat composer.
	'POST /v1/transcribe': json(p.transcription),

	/* /skills */
	'GET /v1/skills': json(p.skills),
	// /reflect runs the synth-cluster skills through the same endpoint.
	'POST /v1/skills/:name/run': json(p.skillRun),

	/* /analytics */
	// The page reports a view event on mount; it is fire-and-forget, but the
	// mock is strict, so it has to be declared like anything else.
	'POST /v1/analytics/events': json({}),
	'GET /v1/analytics/overview': json(p.analyticsOverview),
	'GET /v1/analytics/models': json(p.modelEffectiveness),
	'GET /v1/analytics/team': json(p.teamAnalytics),

	/* /router */
	'GET /v1/router': json(p.routerProfiles),
	'GET /v1/router/catalog': json(p.routerCatalog),
	'GET /v1/router/dashboard': json(p.routerDashboard),
	'GET /v1/router/bindings': json(p.routerBindings),

	/* /teams/boards */
	'GET /v1/boards': json(p.boards),
	'GET /v1/boards/:boardID': json(p.board),

	/* /marketplace */
	'GET /v1/marketplace/plugins': json(p.marketplacePlugins),
	'GET /v1/plugins/installs': json(p.pluginInstalls),
	'GET /v1/plugins/catalog': json(p.pluginCatalog),

	/* /settings/* */
	'GET /v1/me/chat-preferences': json(p.chatPreferences),
	'GET /v1/me/preferences/llm': json(p.llmPreferences),
	'GET /v1/me/providers': json(p.providerCredentials),
	'GET /v1/me/preferences/hybrid-execution': json(p.hybridExecution),
	'GET /v1/soul': json(p.soul),
	'GET /v1/me/apns-categories': json(p.apnsCategories),
	// Echoes the saved prefs back, the way the server answers a PUT.
	'PUT /v1/me/apns-categories': ({ body }) => ({ ...p.apnsCategories, ...body }),
	'GET /v1/apple/consent': json(p.appleConsent),
	'GET /v1/me/connections': json(p.connectionsSummary),
	'GET /v1/me/connections/events': json(p.connectionEvents),
	'GET /v1/calendar/status': json(p.calendarStatus),
	'GET /v1/mail/gmail/status': json(p.gmailStatus),
	'GET /v1/me/location': json(p.lastKnownLocation),
	'GET /v1/me/backup/drive': json(p.driveBackupStatus),
	'PUT /v1/me/backup/drive': ({ body }) => ({ ...p.driveBackupStatus, ...body }),
	'DELETE /v1/me/backup/drive': withStatus(204),
	'POST /v1/me/backup/drive/connect': json({
		authorizeURL: 'https://accounts.google.com/o/oauth2/auth'
	}),
	// The default status is not connected, which the server answers with a 409.
	'POST /v1/me/backup/drive/run': withStatus(409, {
		error: { message: 'Google Drive is not connected' }
	}),
	'GET /v1/settings/hermes': json(p.hermesConfig),
	/* Linking a BYO Hermes dashboard — the credential entry above the mirror card */
	'PUT /v1/me/hermes/cron/config': json(p.hermesCronConfigAccepted),
	/* Hermes mirror: the settings card, the /home Crons card and the /skills group */
	'GET /v1/hermes/mirror/status': json(p.hermesMirrorStatus),
	'POST /v1/hermes/mirror/sync': json(p.hermesMirrorStatusAfterSync),
	'GET /v1/hermes/mirror/jobs': json(p.hermesMirrorJobs),
	'PUT /v1/hermes/mirror/skills/:name': ({ params }) => ({
		name: params.name,
		description: 'Toggled from the web.',
		enabled: false,
		source: 'custom'
	}),
	'GET /v1/me/hermes-gateways': json(p.hermesGateways),
	'GET /v1/me/agent-connections': json(p.agentConnections),
	// Off (404) until a spec overrides it, like a server without MCP_OAUTH_ENABLED.
	'GET /.well-known/oauth-protected-resource': () => withStatus(404, {}),
	/* /agents — LuminaVault's own agent only; no BYO Hermes linked */
	'GET /v1/agents/instances': json(p.agentInstances),
	'GET /v1/agents/sessions': json(p.agentSessions),
	'GET /v1/me/agent-connections/preview': json(p.agentConnectionPreview),
	'GET /v1/me/improvement': json(p.improvementStatus),
	'GET /v1/me/improvement/runs': json(p.improvementRuns),
	'GET /v1/me/improvement/changes': json(p.improvementChanges),
	'POST /v1/me/improvement/changes/:id/approve': ({ params }) =>
		p.improvementChangeDecided(params.id, 'approved'),
	'POST /v1/me/improvement/changes/:id/reject': ({ params }) =>
		p.improvementChangeDecided(params.id, 'rejected'),
	'GET /v1/me/improvement/resources': json(p.improvementResources)
};

const CORS_HEADERS: Record<string, string> = {
	'access-control-allow-origin': '*',
	'access-control-allow-headers': '*',
	'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
	'access-control-expose-headers': '*',
	'cache-control': 'no-store'
};

interface Compiled {
	key: string;
	method: string;
	segments: string[];
	wildcards: number;
	entry: Entry;
}

const COMPILED: Compiled[] = Object.entries(ROUTES).map(([key, entry]) => {
	const [method, path] = key.split(' ');
	const segments = path.split('/').filter(Boolean);
	return {
		key,
		method,
		segments,
		wildcards: segments.filter((s) => s.startsWith(':')).length,
		entry
	};
});

function resolveRoute(
	method: string,
	pathname: string
): { entry: Entry; params: Record<string, string> } | null {
	const parts = pathname.split('/').filter(Boolean);
	let best: { entry: Entry; params: Record<string, string>; wildcards: number } | null = null;

	for (const route of COMPILED) {
		if (route.method !== method) continue;
		// A trailing `:name*` is a catch-all, as the server's vault file path is:
		// it takes every remaining segment, "/" included.
		const last = route.segments.at(-1) ?? '';
		const catchAll = last.startsWith(':') && last.endsWith('*');
		if (catchAll ? parts.length < route.segments.length : route.segments.length !== parts.length)
			continue;

		const params: Record<string, string> = {};
		let ok = true;
		for (let i = 0; i < route.segments.length; i++) {
			const seg = route.segments[i];
			if (catchAll && i === route.segments.length - 1) {
				params[seg.slice(1, -1)] = parts.slice(i).map(decodeURIComponent).join('/');
			} else if (seg.startsWith(':')) params[seg.slice(1)] = decodeURIComponent(parts[i]);
			else if (seg !== parts[i]) {
				ok = false;
				break;
			}
		}
		if (!ok) continue;
		// Prefer the most literal match: a literal segment beats a `:param` in the same place.
		if (!best || route.wildcards < best.wildcards) {
			best = { entry: route.entry, params, wildcards: route.wildcards };
		}
	}

	return best ? { entry: best.entry, params: best.params } : null;
}

/**
 * True for anything this mock owns.
 *
 * `/health` is deliberately conditional: the API exposes a liveness probe at
 * that path, but so does *this app* — `/health` is one of the four legacy
 * routes that 308 to `/today/health`. Intercepting it on the app's own origin
 * would hand the browser `ok` instead of the redirect and silently break the
 * redirect spec. `/v1/` has no such collision; the app owns no routes there.
 */
export function isApiUrl(url: URL, appOrigin: string): boolean {
	if (url.pathname.startsWith('/v1/')) return true;
	if (url.pathname === '/.well-known/oauth-protected-resource') return true;
	return url.pathname === '/health' && url.origin !== appOrigin;
}

/** `first_k_b_compile_completed` → `firstKBCompileCompleted`, the server's view of the wire. */
function camelCaseKeys(value: unknown): unknown {
	if (value === null || typeof value !== 'object') return value;
	if (Array.isArray(value)) return value.map(camelCaseKeys);
	return Object.fromEntries(
		Object.entries(value as Record<string, unknown>).map(([key, val]) => [
			key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()),
			camelCaseKeys(val)
		])
	);
}

/**
 * The decoded request body, or `{}`. Quick capture PUTs a raw markdown body
 * and vision search posts a blob, so "not JSON" has to be ordinary rather than
 * an exception that fails an unrelated spec.
 */
function requestBody(request: PlaywrightRequest): Record<string, unknown> {
	let parsed: unknown;
	try {
		parsed = request.postDataJSON();
	} catch {
		return {};
	}
	const camel = camelCaseKeys(parsed);
	return camel !== null && typeof camel === 'object' && !Array.isArray(camel)
		? (camel as Record<string, unknown>)
		: {};
}

export type OnboardingSnapshot = Record<string, unknown>;

export class ApiMock {
	readonly calls: RecordedCall[] = [];
	/** Requests that hit no table entry. Asserted empty at the end of every test. */
	readonly unmatched: RecordedCall[] = [];

	/**
	 * `GET /v1/onboarding`, mutable for the life of one test.
	 *
	 * Defaults to a finished account so the Get-started card stays off `/home`
	 * everywhere except the spec that is about it; that spec assigns
	 * `api.onboarding = { ...onboardingFresh }` before navigating.
	 */
	onboarding: OnboardingSnapshot = { ...p.onboardingState };

	/**
	 * Per-vault snapshots, for the specs that care that this endpoint is scoped
	 * by `X-Vault-ID`. A vault with no entry here answers with `onboarding`
	 * above, so nothing else in the suite has to know vaults exist.
	 */
	readonly onboardingByVault = new Map<string, OnboardingSnapshot>();

	private readonly overrides = new Map<string, Entry>();

	/** The origin the app itself is served from — see `isApiUrl`. */
	constructor(private readonly appOrigin: string) {}

	/** Replace one route's payload for a single test. Key format: `GET /v1/…`. */
	override(key: string, payload: Entry): void {
		this.overrides.set(key, payload);
	}

	/**
	 * `PATCH /v1/onboarding`, with the server's asymmetry intact: the seven
	 * completion flags are one-way latches that only ever go true, and
	 * `guidedStartDismissed` is the single two-way field, a boolean going out
	 * and a nullable timestamp coming back.
	 */
	patchOnboarding(body: Record<string, unknown>, vaultId: string | null): OnboardingSnapshot {
		const next: OnboardingSnapshot = { ...this.onboardingFor(vaultId) };
		const at = new Date().toISOString();
		for (const [key, value] of Object.entries(body)) {
			if (key === 'guidedStartDismissed') {
				next.guidedStartDismissedAt = value === true ? at : null;
				continue;
			}
			if (value !== true) continue;
			next[key] = true;
			next[`${key}At`] = at;
		}
		this.setOnboarding(next, vaultId);
		return next;
	}

	/** `GET /v1/onboarding` for one vault, falling back to the shared snapshot. */
	onboardingFor(vaultId: string | null): OnboardingSnapshot {
		const scoped = vaultId === null ? undefined : this.onboardingByVault.get(vaultId);
		return scoped ?? this.onboarding;
	}

	private setOnboarding(snapshot: OnboardingSnapshot, vaultId: string | null): void {
		if (vaultId !== null && this.onboardingByVault.has(vaultId)) {
			this.onboardingByVault.set(vaultId, snapshot);
			return;
		}
		this.onboarding = snapshot;
	}

	/**
	 * What the real server does as a side effect of the real work — capture
	 * latches `firstCaptureCompleted`, `POST /v1/memory-compile` latches
	 * `firstKBCompileCompleted`, a finished reply latches `firstQueryCompleted`.
	 * A client never writes these, so a spec that wants one has to reach in here.
	 */
	latch(flag: string): void {
		this.onboarding = {
			...this.onboarding,
			[flag]: true,
			[`${flag}At`]: new Date().toISOString()
		};
	}

	/** Every call this mock has answered for `METHOD /path`, ignoring the query. */
	callsTo(method: string, path: string): RecordedCall[] {
		return this.calls.filter((call) => call.method === method && call.path === path);
	}

	describeUnmatched(): string {
		return this.unmatched.map((c) => `${c.method} ${c.path}${c.search}`).join('\n');
	}

	async install(page: Page): Promise<void> {
		await page.route(
			(url) => isApiUrl(url, this.appOrigin),
			async (route: Route) => this.handle(route)
		);
	}

	private async handle(route: Route): Promise<void> {
		const request = route.request();
		const method = request.method();
		const url = new URL(request.url());

		if (method === 'OPTIONS') {
			await route.fulfill({ status: 204, headers: CORS_HEADERS, body: '' });
			return;
		}

		const call: RecordedCall = {
			method,
			path: url.pathname,
			search: url.search,
			body: requestBody(request),
			headers: request.headers()
		};
		this.calls.push(call);

		// `GET /health` is a plaintext liveness probe, not JSON.
		if (url.pathname === '/health') {
			await route.fulfill({
				status: 200,
				headers: { ...CORS_HEADERS, 'content-type': 'text/plain' },
				body: 'ok'
			});
			return;
		}

		const override = this.overrides.get(`${method} ${url.pathname}`);
		const resolved =
			override !== undefined ? { entry: override, params: {} } : resolveRoute(method, url.pathname);

		if (!resolved) {
			this.unmatched.push(call);
			await route.fulfill({
				status: 501,
				headers: { ...CORS_HEADERS, 'content-type': 'application/json' },
				body: JSON.stringify({
					error: `e2e mock has no entry for "${method} ${url.pathname}" — add one to e2e/fixtures/api-mock.ts`
				})
			});
			return;
		}

		const payload =
			typeof resolved.entry === 'function'
				? (resolved.entry as Responder)({
						params: resolved.params,
						url,
						body: requestBody(request),
						vaultId: request.headers()['x-vault-id'] ?? null,
						mock: this
					})
				: resolved.entry;
		if (isTextPayload(payload)) {
			await route.fulfill({
				status: 200,
				headers: { ...CORS_HEADERS, 'content-type': 'text/plain; charset=utf-8' },
				body: payload[TEXT]
			});
			return;
		}
		if (isBytesPayload(payload)) {
			await route.fulfill({
				status: 200,
				headers: { ...CORS_HEADERS, 'content-type': payload.contentType },
				body: payload[BYTES]
			});
			return;
		}
		const { status, body } = isStatusPayload(payload)
			? { status: payload[STATUS], body: payload.body }
			: { status: 200, body: payload };

		await route.fulfill({
			status,
			headers: { ...CORS_HEADERS, 'content-type': 'application/json' },
			body: JSON.stringify(body ?? {})
		});
	}
}
