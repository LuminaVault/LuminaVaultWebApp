/**
 * Canned API payloads for the e2e suite.
 *
 * Every shape here is derived from a real DTO: the generated OpenAPI types in
 * `src/lib/types/generated/api.d.ts`, or the hand-written domain types in
 * `src/lib/teams/types.ts`, `src/lib/marketplace/types.ts`,
 * `src/lib/workflows/types.ts`, `src/lib/settings/mcp-setup.ts` and
 * `src/lib/settings/self-improvement.svelte.ts`.
 *
 * Two rules keep this honest:
 *  - every field the DTO marks required is present, so a page that reads one
 *    never sees `undefined` where the server would never send it;
 *  - lists are non-empty wherever the page under test renders rows, so the
 *    assertions exercise the loaded state and not the empty state.
 *
 * The wire format is snake_case-tolerant camelCase: `decodeHvJson` in
 * `src/lib/api/json-keys.ts` camel-cases every key on the way in, and
 * camel-casing an already-camelCase key is a no-op. So these objects can be
 * served verbatim.
 */

export const USER_ID = '11111111-1111-4111-8111-111111111111';
export const USER_EMAIL = 'ada@luminavault.test';
export const USER_NAME = 'ada';
export const PERSONAL_VAULT_ID = '22222222-2222-4222-8222-222222222222';
export const TEAM_ID = '33333333-3333-4333-8333-333333333333';
export const ACCESS_TOKEN = 'e2e-access-token';
export const REFRESH_TOKEN = 'e2e-refresh-token';

const NOW = '2026-01-15T09:30:00Z';
const EARLIER = '2026-01-15T08:00:00Z';
const DAY = '2026-01-15';

/** The markdown a skill output renders through `MarkdownContent` on /today. */
export const SKILL_OUTPUT_MARKDOWN = [
	'Yesterday you captured six notes and closed two threads.',
	'',
	'```ts',
	"const vault = 'lumina';",
	'```',
	'',
	'The **through-line** was the migration write-up.'
].join('\n');

export const authResponse = {
	accessToken: ACCESS_TOKEN,
	refreshToken: REFRESH_TOKEN,
	expiresIn: 3600,
	userId: USER_ID,
	username: USER_NAME,
	email: USER_EMAIL,
	vaultInitialized: true
};

export const meResponse = {
	userId: USER_ID,
	email: USER_EMAIL,
	username: USER_NAME,
	isVerified: true,
	isAdmin: false,
	privacyNoCNOrigin: false,
	contextRouting: true,
	autoSaveLinks: true,
	mnemosyneEnabled: true
};

export const vaultStatus = {
	initialized: true,
	createdAt: EARLIER,
	defaultSpaceSlugs: ['inbox', 'work']
};

/* -------------------------------------------------------------- shell --- */

export const teams = [{ id: TEAM_ID, name: 'Lumina Core', role: 'admin', archivedAt: null }];

export const vaults = [
	{
		id: PERSONAL_VAULT_ID,
		teamID: null,
		name: 'Personal',
		isPersonal: true,
		role: 'admin',
		canUseAI: true,
		archivedAt: null
	}
];

export const vaultMembers = [
	{
		id: '44444444-4444-4444-8444-444444444444',
		userID: USER_ID,
		username: USER_NAME,
		email: USER_EMAIL,
		role: 'admin',
		canUseAI: true
	}
];

export const vaultActivity = [
	{
		id: '55555555-5555-4555-8555-555555555555',
		vaultID: PERSONAL_VAULT_ID,
		actorUserID: USER_ID,
		actorName: USER_NAME,
		action: 'memory.created',
		targetType: 'memory',
		targetID: 'mem-1',
		targetTitle: 'Migration write-up',
		createdAt: NOW
	}
];

/* --------------------------------------------------------------- home --- */

export const tasks = [
	{
		id: 'task-1',
		kind: 'compile',
		label: 'Compile vault index',
		state: 'running',
		progress: 0.4,
		startedAt: EARLIER,
		elapsedSeconds: 92
	},
	{
		id: 'task-2',
		kind: 'digest',
		label: 'Weekly digest',
		state: 'completed',
		progress: 1,
		startedAt: EARLIER,
		elapsedSeconds: 12
	}
];

export const insights = [
	{
		id: 'insight-1',
		headline: 'You revisit migration notes every Monday',
		summary: 'Six of the last eight Monday sessions opened the migration write-up.',
		section: 'patterns',
		createdAt: NOW,
		sourceMemoryIDs: ['mem-1'],
		dismissed: false,
		periodStart: '2026-01-08T00:00:00Z',
		periodEnd: '2026-01-15T00:00:00Z'
	}
];

export const dashboardStats = {
	memoriesToday: 6,
	memoriesTotal: 412,
	lastCompileAt: EARLIER
};

export const dashboardProfile = {
	skillsCount: 7,
	jobsCount: 2,
	sessionsCount: 31,
	badgesEarned: 4,
	powerLevel: 5,
	powerXP: 1240
};

export const homeSummary = {
	skillsCount: 7,
	jobsCount: 2,
	remindersCount: 3,
	todosCount: 5,
	projectsCount: 2,
	insightsCount: 1,
	activeProfileName: 'Balanced',
	activeProfileSlug: 'balanced',
	primaryProvider: 'anthropic',
	primaryModel: 'claude-opus-5',
	agentOnline: true,
	memoriesToday: 6,
	memoriesTotal: 412,
	sessionsCount: 31,
	activeJobsCount: 1,
	activeJobs: [tasks[0]],
	skills: ['daily-brief', 'weekly-memo'],
	powerLevel: 5,
	powerXP: 1240,
	badgesEarned: 4,
	streakDays: 9,
	graphPreview: [],
	cronJobsCount: 1,
	cronJobs: [],
	toolsCount: 2,
	tools: ['vault.search', 'memory.upsert'],
	period: 'week',
	periodStats: {
		done: 12,
		captures: 18,
		skillRuns: 6,
		tokens: 84_000,
		previousDone: 9,
		previousCaptures: 15,
		previousSkillRuns: 5,
		previousTokens: 71_000
	},
	periodSeries: [
		{ at: '2026-01-13T00:00:00Z', value: 4 },
		{ at: '2026-01-14T00:00:00Z', value: 7 },
		{ at: '2026-01-15T00:00:00Z', value: 6 }
	],
	periodMix: { captures: 18, jobs: 2, skills: 6, chats: 11 }
};

/**
 * `GET /v1/memory-compile/pending` — nothing waiting to be learned, which is
 * what lets the home glance strip fall through to its review recommendation.
 */
export const memoryCompilePending = { pendingFiles: 0 };

/** `POST /v1/memory-compile` — the one-tap "Sync & Learn" with nothing pending. */
export const memoryCompiled = {
	memoriesIngested: 0,
	memoriesUpdated: 0,
	durationMs: 12,
	runId: '00000000-0000-4000-8000-0000000c0de0',
	pendingMemoryIds: []
};

export const usageSummary = {
	llmTokensIn: 128_400,
	llmTokensOut: 41_200,
	embeddingTokens: 9_800,
	sessionsCount: 31,
	estimatedCostCents: 412,
	periodStart: '2026-01-01T00:00:00Z',
	periodEnd: '2026-01-15T00:00:00Z'
};

const analyticsSummary = {
	sessions: 31,
	aiRequests: 214,
	tokensIn: 128_400,
	tokensOut: 41_200,
	captures: 62,
	retrievals: 188,
	estimatedCostUsdMicros: 4_120_000
};

export const analyticsOverview = {
	scope: 'active',
	vaultId: PERSONAL_VAULT_ID,
	range: '30d',
	periodStart: '2025-12-16T00:00:00Z',
	periodEnd: '2026-01-15T00:00:00Z',
	summary: analyticsSummary,
	daily: [
		{
			date: '2026-01-14',
			sessions: 3,
			aiRequests: 18,
			tokens: 12_400,
			captures: 5,
			retrievals: 14,
			estimatedCostUsdMicros: 310_000
		},
		{
			date: DAY,
			sessions: 2,
			aiRequests: 11,
			tokens: 8_900,
			captures: 6,
			retrievals: 9,
			estimatedCostUsdMicros: 210_000
		}
	],
	memoryHealth: {
		score: 82,
		totalMemories: 412,
		staleCount: 14,
		neverRetrievedCount: 31,
		unorganizedCount: 8,
		pendingReviewCount: 3,
		components: [
			{ key: 'freshness', title: 'Freshness', score: 88, weight: 0.4 },
			{ key: 'coverage', title: 'Coverage', score: 74, weight: 0.6 }
		]
	},
	recommendations: []
};

export const modelEffectiveness = {
	range: '30d',
	models: [
		{
			provider: 'anthropic',
			model: 'claude-opus-5',
			requests: 140,
			successRate: 0.98,
			fallbackRate: 0.02,
			averageLatencyMs: 1240,
			p95LatencyMs: 2600,
			tokens: 96_000,
			estimatedCostUsdMicros: 3_100_000,
			positiveFeedback: 22,
			negativeFeedback: 1,
			satisfactionRate: 0.95
		}
	]
};

export const teamAnalytics = {
	vaultId: PERSONAL_VAULT_ID,
	range: '30d',
	summary: analyticsSummary,
	members: []
};

export const activityFeed = {
	items: [
		{
			id: 'act-1',
			kind: 'memory',
			title: 'Captured “Migration write-up”',
			subtitle: 'from Vault',
			occurredAt: NOW
		},
		{
			id: 'act-2',
			kind: 'achievement',
			title: 'Unlocked Archivist',
			occurredAt: EARLIER
		}
	]
};

export const retrievalHealth = {
	hitRate: 0.86,
	meanTopDistance: 0.24,
	eventsCount: 188,
	leakCount: 0,
	trend: 'improving'
};

/* -------------------------------------------------------------- today --- */

export const memories = [
	{
		id: 'mem-1',
		content: 'The migration write-up is the through-line of this quarter.',
		tags: ['migration', 'quarter'],
		score: 0.91,
		accessCount: 12,
		queryHitCount: 7,
		lastAccessedAt: NOW,
		createdAt: EARLIER,
		updatedAt: NOW,
		reviewState: 'approved'
	},
	{
		id: 'mem-2',
		content: 'Hermes gateways need a health introspection endpoint.',
		tags: ['hermes'],
		score: 0.72,
		accessCount: 3,
		queryHitCount: 1,
		createdAt: EARLIER,
		updatedAt: EARLIER,
		reviewState: 'pending'
	}
];

/** `PATCH /v1/memory/{id}` — the server echoes the updated row back. */
export const memoryPatched = {
	id: 'mem-1',
	content: 'Edited: the migration write-up is the through-line.',
	tags: ['migration', 'edited'],
	score: 0.91,
	accessCount: 12,
	queryHitCount: 7,
	lastAccessedAt: NOW,
	createdAt: EARLIER,
	updatedAt: NOW,
	reviewState: 'approved'
};

/** `POST /v1/skills/{name}/run` — a finished reflection. */
export const skillRun = {
	id: '99999999-8888-7777-6666-555555555555',
	skillName: 'patterns',
	status: 'succeeded',
	markdown: '# Themes\n\nThe migration write-up keeps coming back.',
	savedPath: 'reflections/2026-09-12/patterns-untitled.md',
	modelUsed: 'claude-sonnet-5',
	startedAt: EARLIER,
	endedAt: NOW
};

/** `POST /v1/transcribe` — speech to text. */
export const transcription = {
	id: 'tr-1',
	text: 'remember the traefik router',
	language: 'en',
	confidence: 0.97,
	durationSeconds: 2.4
};

/** `POST /v1/vision/search` — memories nearest an image, closest first. */
export const visionSearch = {
	hits: [
		{
			id: 'mem-1',
			content: 'The migration write-up is the through-line of this quarter.',
			distance: 0.184,
			createdAt: EARLIER
		}
	],
	model: 'embed-image-v3.0'
};

export const achievements = [
	{
		key: 'archivist',
		title: 'Archivist',
		description: 'Capture 400 memories.',
		tier: 'gold',
		progressCount: 412,
		targetCount: 400,
		unlockedAt: EARLIER
	},
	{
		key: 'streaker',
		title: 'Streaker',
		description: 'Nine days in a row.',
		tier: 'silver',
		progressCount: 9,
		targetCount: 14
	}
];

export const meToday = {
	date: DAY,
	memories,
	achievements: [achievements[0]],
	soulExcerpt: 'Direct, concrete, and allergic to filler.',
	suggestedActions: ['Review the two pending memories', 'Publish the migration write-up']
};

/** `GET /v1/auth/me/billing` — a trial account with enforcement on. */
export const billingResponse = {
	tier: 'trial',
	tierOverride: '',
	inTrial: true,
	daysRemaining: 9,
	enforcementEnabled: true
};

export const skillOutputs = {
	outputs: [
		{
			id: 'out-1',
			skillName: 'daily-brief',
			source: 'builtin',
			kind: 'daily_brief',
			headline: 'Daily brief for 15 January',
			body: SKILL_OUTPUT_MARKDOWN,
			createdAt: NOW
		}
	],
	streakDays: 9,
	activeRun: false
};

export const healthEvents = {
	events: [
		{
			id: 'health-1',
			eventType: 'steps',
			valueNumeric: 8241,
			unit: 'count',
			recordedAt: NOW,
			source: 'iPhone'
		}
	],
	limit: 50,
	offset: 0
};

export const healthDaily = {
	type: 'steps',
	days: [
		{ date: '2026-01-14', total: 7_912, average: 7_912, count: 1 },
		{ date: DAY, total: 8_241, average: 8_241, count: 1 }
	]
};

/* -------------------------------------------------------------- brain --- */

/*
 * `GET /v1/brain/graph` — one graph across both vaults (BrainGraphResponse in
 * `src/lib/types/generated/api-go.d.ts`). 22 notes and memories, every hub
 * kind with at least two members (so all of them stay visible), one orphan,
 * and three similar edges served only when `links` asks for `similar`.
 * `brainGraphFor` answers a request the way the server does: edges of the
 * kinds asked for, nodes of the vaults asked for, weights recounted.
 */
const BRAIN_TEAM_VAULT = '22222222-2222-4222-8222-222222222223';
const BRAIN_SPACE_P = 'AAAAAAAA-5555-4555-8555-000000000001';
const BRAIN_SPACE_T = 'AAAAAAAA-5555-4555-8555-000000000002';
const brainItem = (n: number) => `AAAAAAAA-0000-4000-8000-${String(n).padStart(12, '0')}`;

const BRAIN_LABELS: [string, 'note' | 'memory'][] = [
	['Migration write-up', 'note'],
	['Migration rollback plan', 'note'],
	['Database cutover checklist', 'note'],
	['Migration retro', 'memory'],
	['Hermes introspection', 'memory'],
	['Hermes prompt notes', 'note'],
	['Cloudflare worker limits', 'note'],
	['Weekly planning', 'memory'],
	['Schema review', 'note'],
	['Coffee with Sam', 'memory'],
	['Reading list', 'note'],
	['Model comparison', 'memory'],
	['Index tuning', 'note'],
	['Quarter goals', 'memory'],
	['Hermes roadmap', 'note'],
	['Design system tokens', 'note'],
	['Design critique', 'memory'],
	['Pairing with Claude', 'memory'],
	['Hermes evaluation', 'note'],
	['Edge caching', 'note'],
	['Team offsite', 'note'],
	['Loose thought', 'note']
];

/** Items 1 to 14 live in Personal, 15 to 22 in Acme. Item 22 is the orphan. */
const brainItems = BRAIN_LABELS.map(([label, kind], i) => {
	const n = i + 1;
	const personal = n <= 14;
	const space = [1, 2, 8].includes(n) ? BRAIN_SPACE_P : [16, 21].includes(n) ? BRAIN_SPACE_T : null;
	return {
		id: brainItem(n),
		kind,
		label,
		vaultID: personal ? PERSONAL_VAULT_ID : BRAIN_TEAM_VAULT,
		...(space ? { spaceID: space } : {}),
		weight: 0,
		createdAt: EARLIER
	};
});

export const BRAIN_KNOWLEDGE_HERMES = '33333333-3333-4333-8333-000000000001';
export const BRAIN_KNOWLEDGE_CLOUDFLARE = '33333333-3333-4333-8333-000000000002';
const BRAIN_KNOWLEDGE_HERMES_TEAM = '33333333-3333-4333-8333-000000000003';

const BRAIN_AUTHOR_USER = `author:user:${USER_ID.toUpperCase()}`;
const BRAIN_AUTHOR_MODEL = 'author:model:anthropic/claude-opus-5';
const brainHubs = [
	{ id: 'tag:migration', kind: 'tag', label: 'migration', weight: 0 },
	{ id: 'tag:hermes', kind: 'tag', label: 'hermes', weight: 0 },
	{ id: 'tag:design', kind: 'tag', label: 'design', weight: 0 },
	{ id: BRAIN_AUTHOR_USER, kind: 'author', label: 'ada', weight: 0 },
	{ id: BRAIN_AUTHOR_MODEL, kind: 'author', label: 'claude-opus-5', weight: 0 },
	// Entity hubs carry the knowledge-node id per vault: "Explain connection"
	// sends the ones in the active vault (Personal).
	{
		id: 'entity:hermes',
		kind: 'entity',
		label: 'Hermes',
		weight: 0,
		refs: [
			{ vaultID: BRAIN_TEAM_VAULT, id: BRAIN_KNOWLEDGE_HERMES_TEAM },
			{ vaultID: PERSONAL_VAULT_ID.toUpperCase(), id: BRAIN_KNOWLEDGE_HERMES }
		]
	},
	{
		id: 'entity:cloudflare',
		kind: 'entity',
		label: 'Cloudflare',
		weight: 0,
		refs: [{ vaultID: PERSONAL_VAULT_ID.toUpperCase(), id: BRAIN_KNOWLEDGE_CLOUDFLARE }]
	},
	{
		id: `space:${BRAIN_SPACE_P}`,
		kind: 'space',
		label: 'Work',
		vaultID: PERSONAL_VAULT_ID,
		weight: 0
	},
	{
		id: `space:${BRAIN_SPACE_T}`,
		kind: 'space',
		label: 'Offsite',
		vaultID: BRAIN_TEAM_VAULT,
		weight: 0
	}
];

type BrainEdgeFixture = { from: string; to: string; kind: string; weight?: number };
const hubEdges = (hub: string, kind: string, members: number[]): BrainEdgeFixture[] =>
	members.map((n) => ({ from: brainItem(n), to: hub, kind }));
const itemEdges = (kind: string, pairs: [number, number][]): BrainEdgeFixture[] =>
	pairs.map(([a, b]) => ({ from: brainItem(a), to: brainItem(b), kind }));

const brainEdges: BrainEdgeFixture[] = [
	...hubEdges('tag:migration', 'tag', [1, 2, 3, 4]),
	...hubEdges('tag:hermes', 'tag', [5, 6, 15]),
	...hubEdges('tag:design', 'tag', [16, 17]),
	...hubEdges(BRAIN_AUTHOR_USER, 'author', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
	...hubEdges(BRAIN_AUTHOR_MODEL, 'author', [11, 12, 18]),
	...hubEdges('entity:hermes', 'entity', [5, 15, 19]),
	...hubEdges('entity:cloudflare', 'entity', [7, 20]),
	...hubEdges(`space:${BRAIN_SPACE_P}`, 'space', [1, 2, 8]),
	...hubEdges(`space:${BRAIN_SPACE_T}`, 'space', [16, 21]),
	...itemEdges('link', [
		[1, 2],
		[2, 3],
		[3, 9],
		[15, 16],
		[4, 13]
	]),
	...itemEdges('source', [
		[10, 1],
		[14, 9]
	])
];

const brainSimilar: BrainEdgeFixture[] = [
	{ from: brainItem(6), to: brainItem(7), kind: 'similar', weight: 0.82 },
	{ from: brainItem(11), to: brainItem(12), kind: 'similar', weight: 0.77 },
	{ from: brainItem(19), to: brainItem(20), kind: 'similar', weight: 0.7 }
];

export const brainVaults = [
	{ id: PERSONAL_VAULT_ID, name: 'Personal', personal: true },
	{ id: BRAIN_TEAM_VAULT, name: 'Acme', personal: false }
];

/** What the page shows for the default request: every note and memory, every edge. */
export const brainCounts = {
	notes: brainItems.length,
	links: brainEdges.length,
	tagLinks: brainEdges.filter((e) => e.kind === 'tag').length,
	similarLinks: brainSimilar.length
};

export const brainItemID = brainItem;

/**
 * The graph the server would send for `url`'s `links`, `vaults`, `focus` and
 * `depth`. A focus (matched in either case, as the server does) keeps the
 * points within `depth` steps of it over the links asked for; one the graph
 * does not know gives `null`, which the mock answers with a 404.
 */
export function brainGraphFor(url: URL) {
	const links = new Set((url.searchParams.get('links') ?? '').split(',').filter(Boolean));
	const vaultParam = url.searchParams.get('vaults');
	const wanted = vaultParam ? new Set(vaultParam.toUpperCase().split(',')) : null;
	const inVault = (n: { vaultID?: string }) => !wanted || !n.vaultID || wanted.has(n.vaultID);
	let nodes = [...brainItems, ...brainHubs].filter(inVault).map((n) => ({ ...n }));
	const ids = new Set(nodes.map((n) => n.id));
	let edges = [...brainEdges, ...brainSimilar].filter(
		(e) => links.has(e.kind) && ids.has(e.from) && ids.has(e.to)
	);
	const focusParam = url.searchParams.get('focus');
	if (focusParam) {
		const focus = nodes.find((n) => n.id.toUpperCase() === focusParam.toUpperCase());
		if (!focus) return null;
		const depth = Math.max(1, Number(url.searchParams.get('depth') ?? 1));
		const near = new Set([focus.id]);
		for (let step = 0; step < depth; step++) {
			for (const e of edges) {
				if (near.has(e.from) || near.has(e.to)) {
					near.add(e.from);
					near.add(e.to);
				}
			}
		}
		nodes = nodes.filter((n) => near.has(n.id));
		edges = edges.filter((e) => near.has(e.from) && near.has(e.to));
	}
	const weight = new Map<string, number>();
	for (const e of edges) {
		weight.set(e.from, (weight.get(e.from) ?? 0) + 1);
		weight.set(e.to, (weight.get(e.to) ?? 0) + 1);
	}
	for (const n of nodes) n.weight = weight.get(n.id) ?? 0;
	return {
		generatedAt: NOW,
		truncated: false,
		vaults: brainVaults.filter((v) => !wanted || wanted.has(v.id)),
		nodes,
		edges
	};
}

/** As `brainGraphFor`, with the item window cut (the server's `truncated`). */
export function brainGraphTruncated(url: URL) {
	const graph = brainGraphFor(url);
	return graph && { ...graph, truncated: true };
}

/** Acme, the second fixture vault (items 15 to 22); Personal is the active one. */
export const BRAIN_TEAM_VAULT_ID = BRAIN_TEAM_VAULT;

/** `POST /v1/knowledge/connections/explain` for the two entity hubs above. */
export const brainExplanation = {
	explanation: 'Hermes runs its gateways behind Cloudflare workers.',
	paths: [
		{
			id: '44444444-4444-4444-8444-000000000001',
			nodes: [
				{
					id: BRAIN_KNOWLEDGE_HERMES,
					kind: 'entity',
					label: 'Hermes',
					confidence: 0.9,
					evidence: []
				},
				{
					id: BRAIN_KNOWLEDGE_CLOUDFLARE,
					kind: 'entity',
					label: 'Cloudflare',
					confidence: 0.86,
					evidence: [
						{
							id: '55555555-5555-4555-8555-000000000001',
							// Lowercase on purpose (the server sends uppercase): the page must still match it to the graph's ids.
							memoryID: brainItem(5).toLowerCase(),
							quote: 'Hermes gateways sit behind a Cloudflare worker.'
						}
					]
				}
			],
			edges: [],
			confidence: 0.78
		}
	],
	confidence: 0.78,
	caveats: ['Only two memories mention both.']
};

/** A new account: nothing captured yet. */
export const brainGraphEmpty = {
	generatedAt: NOW,
	truncated: false,
	vaults: [brainVaults[0]],
	nodes: [],
	edges: []
};

/* ---------------------------------------------------------- knowledge --- */

export const memoryList = { memories, limit: 50, offset: 0 };
/** `POST /v1/memory/search`: a hit is not a whole memory, only what was found. */
export const memorySearch = {
	hits: [
		{
			id: memories[0].id,
			content: memories[0].content,
			distance: 0.12,
			createdAt: memories[0].createdAt
		}
	],
	summary: 'One memory is about the migration.'
};
export const memoryLineage = { memory: memories[0], ancestors: [], descendants: [] };
/** Saved by an agent key, then edited by the user — the two lines the Source panel names. */
export const memoryProvenance = {
	memoryID: 'mem-1',
	contributions: [
		{
			id: 'contrib-1',
			operation: 'create',
			actor: 'model',
			source: 'manual',
			model: { provider: 'mcp:claude_code', model: 'work laptop' },
			sourceReference: 'agent_connection:conn-1#save-1',
			createdAt: EARLIER
		},
		{
			id: 'contrib-2',
			operation: 'update',
			actor: 'user',
			source: 'manual',
			createdAt: NOW
		}
	]
};

export const spaces = [
	{
		id: 'space-1',
		name: 'Work notes',
		slug: 'work-notes',
		description: 'Everything job-shaped.',
		color: '#67e8f9',
		icon: 'briefcase',
		category: 'work',
		noteCount: 42,
		lastCompiledAt: EARLIER,
		createdAt: EARLIER
	}
];

/**
 * `POST /v1/capture/safari` — 202 with the real vault path already allocated.
 * The path matches a row in `vaultFiles` so the feed's optimistic row can be
 * seen reconciling against the listed one.
 */
export const captureSafari = {
	id: 'capture-1',
	path: 'inbox/2026-09-12-143005-example-com-ab12cd34.md',
	status: 'accepted'
};

export const vaultFiles = {
	files: [
		{
			id: 'file-1',
			path: 'notes/migration.md',
			contentType: 'text/markdown',
			sizeBytes: 2048,
			sha256: 'a'.repeat(64),
			processedAt: EARLIER,
			createdAt: EARLIER
		}
	]
};

/** `POST /v1/vault/files/move` — the same row, at the name you asked for. */
export const vaultFileMoved = {
	...vaultFiles.files[0],
	path: 'notes/renamed.md'
};

export const vaultFileBody = SKILL_OUTPUT_MARKDOWN;

/** `GET /v1/vault/links/:id` — no links, so the panel shows its empty state by default. */
/** `GET /v1/vault/trash`: empty unless a spec overrides it. */
export const vaultTrash = { items: [] };

/** `POST /v1/vault/trash/:id/restore`: the restored file. */
export const vaultTrashRestored = {
	id: 'file-restored',
	path: 'inbox/restored.md',
	contentType: 'text/markdown',
	sizeBytes: 12,
	createdAt: '2026-11-15T10:00:00Z'
};

export const vaultLinks = {
	vaultFileID: 'file-1',
	path: 'notes/migration.md',
	outgoing: [],
	incoming: []
};

export const ingestionBatches = { batches: [] };

/** `GET /v1/memos` — Lumina's notebook. */
export const memos = [
	{
		id: 'memo-1',
		title: 'What the migration actually changed',
		path: 'memos/2026-09-11/migration.md',
		createdAt: EARLIER,
		summary: 'Three things moved; one of them was load-bearing.'
	}
];

/** `POST /v1/memos` — a freshly written memo comes back inline. */
export const memoGenerated = {
	vaultFileId: '11111111-2222-3333-4444-555555555555',
	markdown: '# Written just now\n\nThe through-line was the migration write-up.'
};

/** `POST /v1/vault/files` — what a captured note comes back as. */
export const vaultUpload = {
	path: 'inbox/2026-09-12-14-30-05-captured.md',
	size: 27,
	contentType: 'text/markdown',
	sha256: 'b'.repeat(64),
	// The memory a `note=true` upload wrote — what "Connects to N" asks about.
	memoryId: 'mem-1'
};

/** `GET /v1/memory/{id}/related` — nearest first; never the memory itself. */
export const memoryRelated = {
	memoryId: 'mem-1',
	items: [
		{
			id: 'mem-rel-1',
			snippet: 'Gateway health checks belong on the Hermes dashboard.',
			kind: 'decision',
			createdAt: EARLIER,
			similarity: 0.82
		},
		{
			id: 'mem-rel-2',
			snippet: 'The quarter plan leans on the migration write-up.',
			createdAt: EARLIER,
			similarity: 0.71
		}
	]
};

function recapDays(count: number, endDay: Date) {
	return Array.from({ length: count }, (_, index) => {
		const date = new Date(endDay);
		date.setUTCDate(endDay.getUTCDate() - (count - 1 - index));
		// A recognisable shape: quiet days, then a busy one, then a lighter one.
		const busy = index === count - 2;
		const light = index === count - 1 || index === count - 5;
		return {
			date: date.toISOString().slice(0, 10),
			captures: busy ? 3 : light ? 1 : 0,
			learned: busy ? 2 : 0,
			asked: busy ? 1 : light ? 1 : 0,
			reviewed: busy ? 1 : 0
		};
	});
}

function recap(range: '7d' | '30d') {
	const days = range === '7d' ? 7 : 30;
	const daily = recapDays(days, new Date('2026-10-15T00:00:00Z'));
	const sum = (key: 'captures' | 'learned' | 'asked' | 'reviewed') =>
		daily.reduce((total, day) => total + day[key], 0);
	return {
		range,
		start: daily[0].date,
		end: daily[daily.length - 1].date,
		timezone: 'Europe/Lisbon',
		totals: {
			captures: sum('captures'),
			learned: sum('learned'),
			asked: sum('asked'),
			reviewed: sum('reviewed'),
			activeDays: 3,
			streakDays: 2
		},
		previousTotals: {
			captures: 2,
			learned: 2,
			asked: 5,
			reviewed: 0,
			activeDays: 2,
			streakDays: 1
		},
		daily,
		kinds: { preference: 1, decision: 2, fact: 0, note: 2 },
		highlights: [
			{
				kind: 'decision',
				refId: 'mem-1',
				title: 'The migration write-up is the through-line of this quarter.',
				date: '2026-10-14T10:00:00Z'
			},
			{
				kind: 'achievement',
				refId: 'streak_3',
				title: 'Three days running',
				date: '2026-10-15T08:00:00Z'
			}
		],
		shareText: `My last ${days} days on LuminaVault: ${sum('captures')} captures, ${sum('learned')} things learned, ${sum('asked')} questions asked, a 2-day streak.`
	};
}

/** `GET /v1/me/recap?range=7d` — Oct 9 to Oct 15. */
export const recapWeek = recap('7d');
/** `GET /v1/me/recap?range=30d` — Sep 16 to Oct 15. */
export const recapMonth = recap('30d');

/**
 * `GET /v1/me/resurface` — the server's lane order: due, on this day, fading.
 * The mock slices it to the requested `limit` (default 3), so Home sees the
 * first three and `/today` all four.
 */
export const resurfaceItems = [
	{
		memoryId: 'mem-r1',
		snippet: 'Use advisory locks so two importers never run at once.',
		kind: 'decision',
		createdAt: '2026-10-09T09:00:00Z',
		reason: 'due',
		why: 'You asked to see this again'
	},
	{
		memoryId: 'mem-r2',
		snippet: 'Weekly reviews beat monthly ones for keeping notes alive.',
		kind: 'preference',
		createdAt: '2025-10-16T09:00:00Z',
		reason: 'onThisDay',
		why: 'Saved a year ago today'
	},
	{
		memoryId: 'mem-r3',
		snippet: 'Keep the release checklist next to the deploy script.',
		kind: 'decision',
		createdAt: '2026-03-02T09:00:00Z',
		reason: 'fading',
		why: "A decision you haven't revisited since March 2026"
	},
	{
		memoryId: 'mem-r4',
		snippet: 'Morning focus blocks work better without Slack open.',
		kind: 'preference',
		createdAt: '2026-04-11T09:00:00Z',
		reason: 'fading',
		why: "A preference you haven't revisited since April 2026"
	}
];

/**
 * `GET /v1/me/learned` — "What I learned this week": one proposed SOUL.md
 * change and two new memories, so both groups render and the Home row reads
 * "3 new".
 */
export const learnedDigest = {
	since: '2026-01-08T09:30:00Z',
	until: NOW,
	soulChanges: [
		{
			id: 'soul-chg-1',
			title: 'You like answers that lead with the decision',
			summary: 'Add to Voice: open with the call, then the reasoning.',
			createdAt: '2026-01-13T09:00:00Z'
		}
	],
	memories: [
		{
			id: 'mem-l1',
			snippet: 'Ship the importer behind a feature flag first.',
			kind: 'decision',
			reviewState: 'pending',
			createdAt: '2026-01-12T09:00:00Z'
		},
		{
			id: 'mem-l2',
			snippet: 'Prefers async standups over a daily call.',
			kind: 'preference',
			reviewState: 'auto',
			createdAt: '2026-01-10T09:00:00Z'
		}
	]
};

/** `POST /v1/me/improvement/changes/{id}/approve|reject` — the change, decided. */
export function improvementChangeDecided(id: string, state: 'approved' | 'rejected') {
	return {
		change: {
			id,
			kind: 'soul',
			state,
			title: 'Decided change',
			summary: '',
			createdAt: EARLIER
		}
	};
}

/** `POST /v1/memory/{id}/review` — what the server says each answer scheduled. */
export function memoryReviewed(memoryId: string, action: unknown) {
	const days = action === 'soon' ? 3 : action === 'later' ? 30 : null;
	return {
		memoryId,
		reviewedAt: NOW,
		reviewCount: 1,
		...(days === null
			? {}
			: { nextReviewAt: new Date(Date.parse(NOW) + days * 86_400_000).toISOString() }),
		...(action === 'never' ? { resurfaceMuted: true } : {})
	};
}

/** `POST /v1/ingestions` — a captured link becomes a one-item batch. */
export const ingestionBatchCreated = {
	id: 'batch-1',
	status: 'pending',
	createdAt: NOW,
	items: [
		{
			id: 'item-1',
			kind: 'url',
			status: 'pending',
			url: 'https://example.com/article',
			uploadedBytes: 0
		}
	]
};

export const hermesCapabilities = {
	capabilities: {
		maxFileBytes: 25_000_000,
		acceptedContentTypes: ['text/*', 'application/pdf'],
		chunkSizeBytes: 1_000_000
	}
};

/* --------------------------------------------------------------- work --- */

export const todos = {
	todos: [
		{ id: 'todo-1', title: 'Publish the write-up', done: false, createdAt: EARLIER },
		{ id: 'todo-2', title: 'Reply to Hermes thread', done: true, createdAt: EARLIER }
	]
};

export const projects = {
	projects: [
		{
			id: 'proj-1',
			name: 'Q1 migration',
			description: 'Move the vault onto the new index.',
			archived: false,
			todoCount: 5,
			createdAt: EARLIER
		}
	]
};

export const reminders = {
	reminders: [
		{
			id: 'rem-1',
			title: 'Weekly review',
			body: 'Read the digest before standup.',
			fireAt: '2026-01-16T08:00:00Z',
			createdAt: EARLIER
		}
	]
};

export const sessions = {
	sessions: [
		{
			id: 'sess-1',
			title: 'Migration planning',
			preview: 'What is left before we cut over?',
			messageCount: 14,
			lastMessageAt: NOW,
			pinned: false,
			archived: false
		}
	]
};

export const skills = {
	skills: [
		{
			id: 'skill-1',
			source: 'builtin',
			name: 'daily-brief',
			title: 'Daily brief',
			descriptionText: 'Summarises the day every morning.',
			capability: 'medium',
			schedule: '0 7 * * *',
			enabled: true,
			lastRunAt: EARLIER,
			lastStatus: 'success',
			dailyRunCount: 1,
			dailyRunCap: 4,
			bodyExcerpt: 'Reads the last 24h of captures and writes a brief.'
		},
		// Mirrored from the user's own Hermes: `source: "hermes"`, id `hermes-<name>`,
		// runs there and not here (`/run` answers 400 `hermes_skill_runs_on_hermes`).
		{
			id: 'hermes-kb-compile',
			source: 'hermes',
			name: 'kb-compile',
			title: 'kb-compile',
			descriptionText: 'Compiles raw notes into the wiki on your Hermes.',
			capability: 'medium',
			enabled: true,
			dailyRunCount: 0,
			dailyRunCap: 0,
			bodyExcerpt: 'Runs on Hermes.'
		}
	]
};

export const chatInbox = {
	items: [
		{
			id: 'conv-1',
			title: 'Migration planning',
			preview: 'What is left before we cut over?',
			messageCount: 14,
			lastMessageAt: NOW,
			sourceLabel: 'Web',
			providerID: 'anthropic',
			model: 'claude-opus-5',
			pinned: false,
			archived: false
		}
	]
};

export const chatSuggestions = {
	suggestions: ['Summarise this week', 'What did I decide about Hermes?']
};

/* ------------------------------------------------------------ studio --- */

export const workflowTemplates = {
	templates: [
		{
			id: 'tpl-1',
			slug: 'daily-digest',
			name: 'Daily digest',
			descriptionText: 'Collect, summarise, send.',
			category: 'automation'
		}
	]
};

export const workflowLimits = {
	maxWorkflows: 20,
	usedWorkflows: 1,
	maxRunsPerDay: 100,
	usedRunsToday: 3,
	managedSpendUsdMicros: 120_000,
	managedSpendLimitUsdMicros: 5_000_000
};

export const workflows = {
	workflows: [
		{
			id: 'wf-1',
			name: 'Daily digest',
			descriptionText: 'Collect, summarise, send.',
			enabled: true,
			trigger: 'schedule',
			draftRevision: 3,
			publishedVersion: 2,
			lastRunStatus: 'succeeded',
			lastRunAt: EARLIER,
			pendingApprovalCount: 0,
			isLegacyJob: false,
			createdAt: EARLIER,
			updatedAt: NOW
		}
	]
};

export const workflowRuns = {
	runs: [
		{
			id: 'run-1',
			workflowID: 'wf-1',
			workflowName: 'Daily digest',
			version: 2,
			status: 'succeeded',
			trigger: 'schedule',
			createdAt: EARLIER,
			startedAt: EARLIER,
			endedAt: NOW,
			nodeRuns: []
		}
	]
};

export const workflowApprovals = { approvals: [] };

export const boards = [
	{ id: 'board-1', name: 'Roadmap', vaultID: PERSONAL_VAULT_ID, cardCount: 3, updatedAt: NOW }
];

export const board = {
	id: 'board-1',
	name: 'Roadmap',
	vaultID: PERSONAL_VAULT_ID,
	version: 4,
	columns: [
		{
			id: 'col-1',
			name: 'Now',
			position: 0,
			cards: [
				{
					id: 'card-1',
					title: 'Cut over the index',
					body: '',
					position: 0,
					columnID: 'col-1',
					createdAt: EARLIER,
					updatedAt: NOW
				}
			]
		},
		{ id: 'col-2', name: 'Next', position: 1, cards: [] }
	],
	createdAt: EARLIER,
	updatedAt: NOW
};

/* ------------------------------------------------------------- router --- */

const routerAction = {
	kind: 'sequential',
	routes: [{ provider: 'anthropic', model: 'claude-opus-5' }],
	retryPolicy: 'fast'
};

export const routerProfiles = {
	profiles: [
		{
			id: 'profile-balanced',
			name: 'Balanced',
			mode: 'managed',
			isPreset: true,
			objective: { quality: 50, cost: 25, latency: 25 },
			budget: { softLimitUsdMicros: 5_000_000, hardLimitUsdMicros: 10_000_000 },
			allowedProviders: ['anthropic', 'openai'],
			blockedProviders: [],
			defaultAction: routerAction,
			rules: [
				{
					id: 'rule-1',
					name: 'Coding goes to Opus',
					enabled: true,
					priority: 10,
					taskTypes: ['coding'],
					surfaces: ['chat'],
					action: routerAction
				}
			],
			routingPolicy: 'balanced',
			revision: 3,
			createdAt: EARLIER,
			updatedAt: NOW
		}
	],
	defaultProfileID: 'profile-balanced'
};

export const routerCatalog = {
	models: [
		{
			provider: 'anthropic',
			model: 'claude-opus-5',
			displayName: 'Claude Opus 5',
			taskQuality: { general: 96, coding: 98, reasoning: 97 },
			inputPerMillionUsdMicros: 15_000_000,
			outputPerMillionUsdMicros: 75_000_000,
			defaultLatencyMs: 1200,
			capabilities: ['tools', 'vision']
		}
	],
	taskTypes: ['general', 'reasoning', 'coding', 'summarization'],
	surfaces: ['chat', 'query', 'workflow'],
	customProfilesAllowed: true,
	ensemblesAllowed: true
};

export const routerDashboard = {
	periodStart: '2026-01-01T00:00:00Z',
	periodEnd: '2026-01-15T00:00:00Z',
	requests: 214,
	successfulRequests: 210,
	fallbackCount: 4,
	tokensIn: 128_400,
	tokensOut: 41_200,
	estimatedCostUsdMicros: 4_120_000,
	averageLatencyMs: 1240,
	monthlySoftLimitUsdMicros: 5_000_000,
	monthlyHardLimitUsdMicros: 10_000_000
};

export const routerBindings = {
	bindings: [{ id: 'bind-1', scope: 'user', scopeID: USER_ID, profileID: 'profile-balanced' }]
};

/* -------------------------------------------------------- marketplace --- */

const publisher = {
	id: 'pub-1',
	handle: 'lumina',
	displayName: 'Lumina Labs',
	bio: 'First-party plugins.',
	verified: true,
	status: 'approved'
};

export const marketplacePlugins = {
	items: [
		{
			slug: 'readwise',
			name: 'Readwise',
			summary: 'Pull highlights into the vault.',
			description: 'Syncs Readwise highlights into your vault on a schedule.',
			category: 'connector',
			screenshots: [],
			publisher,
			latestVersion: {
				id: 'ver-1',
				version: '1.4.0',
				status: 'approved',
				runtimeKind: 'declarative',
				permissions: ['vault.write', 'network.fetch'],
				networkHosts: ['readwise.io'],
				changelog: 'Faster incremental sync.',
				publishedAt: EARLIER,
				tools: []
			},
			featured: true,
			ratingAverage: 4.6,
			ratingCount: 38,
			installCount: 1204,
			configFields: [{ key: 'token', label: 'Access token', kind: 'secret', isRequired: true }]
		}
	]
};

export const pluginInstalls = {
	items: [
		{
			id: 'install-1',
			pluginSlug: 'readwise',
			status: 'enabled',
			hasConfig: true,
			createdAt: EARLIER,
			lastSyncAt: NOW,
			marketplaceVersionId: 'ver-1',
			grantedPermissions: ['vault.write', 'network.fetch']
		}
	]
};

export const pluginCatalog = {
	items: [
		{
			slug: 'readwise',
			name: 'Readwise',
			summary: 'Pull highlights into the vault.',
			description: 'Syncs Readwise highlights into your vault on a schedule.',
			category: 'connector',
			capabilityKind: 'connector',
			iconSlug: 'readwise',
			version: '1.4.0',
			publisher: 'Lumina Labs',
			verified: true,
			configFields: [{ key: 'token', label: 'Access token', kind: 'secret', isRequired: true }]
		}
	]
};

/* ----------------------------------------------------------- settings --- */

export const chatPreferences = {
	preferences: { autoExpandThinking: false, sendOnReturn: true }
};

/** An Anthropic key and no OpenRouter credential: an own-key profile cannot save Auto. */
export const providerCredentials = {
	providers: [
		{ provider: 'anthropic', kind: 'apiKey', hasCredential: true },
		{ provider: 'openRouter', kind: 'apiKey', hasCredential: false }
	]
};

export const llmPreferences = {
	mode: 'managed',
	primaryProvider: 'anthropic',
	primaryModel: 'claude-opus-5',
	fallbackChain: [{ provider: 'openai', model: 'gpt-5' }],
	allowedProviders: ['anthropic', 'openai'],
	blockedProviders: []
};

export const hybridExecution = {
	enabled: false,
	localToolsEnabled: false,
	deviceCount: 0
};

export const soul = {
	markdown: '# Voice\n\nDirect, concrete, and allergic to filler.',
	updatedAt: NOW
};

export const apnsCategories = {
	chatEnabled: true,
	nudgeEnabled: false,
	digestEnabled: true
};

export const appleConsent = {
	consents: [
		{ domain: 'health', allowed: true, allowWrites: false, lastSyncAt: NOW },
		{ domain: 'calendar', allowed: false, allowWrites: false },
		{ domain: 'reminders', allowed: false, allowWrites: false },
		{ domain: 'photos', allowed: false, allowWrites: false },
		{ domain: 'files', allowed: true, allowWrites: true, lastSyncAt: EARLIER }
	]
};

export const connectionsSummary = {
	connections: [
		{
			id: 'conn-anthropic',
			kind: 'llm_provider',
			title: 'Anthropic',
			subtitle: 'claude-opus-5',
			health: 'connected',
			providerID: 'anthropic',
			lastCheckedAt: NOW
		},
		{
			id: 'conn-hermes',
			kind: 'hermes_server',
			title: 'Hermes',
			subtitle: 'Managed',
			health: 'needs_setup',
			lastCheckedAt: NOW,
			statusDetail: 'No Hermes server linked yet.',
			actionHint: 'configure_hermes'
		}
	],
	checkedAt: NOW
};

export const connectionEvents = {
	events: [
		{
			id: 'evt-1',
			connectionID: 'conn-hermes',
			kind: 'hermes_server',
			outcome: 'failure',
			message: 'No Hermes server linked yet.',
			occurredAt: EARLIER
		}
	]
};

export const hermesConfig = {
	baseUrl: 'https://hermes.luminavault.test',
	hasAuthHeader: true,
	verifiedAt: EARLIER
};

/**
 * `GET /v1/hermes/mirror/status` for a BYO Hermes whose dashboard takes the
 * token — the healthy card. Specs derive the oauth_only variant from it.
 */
export const hermesMirrorStatus = {
	transport: 'remote',
	lastSyncAt: EARLIER,
	lastStatus: 'ok',
	skillsCount: 4,
	jobsCount: 2,
	vaultFilesCount: 120,
	vaultPath: '/home/hermes/knowledge',
	vaultState: 'detected',
	sessionsImported: 12,
	dashboard: {
		reachable: true,
		authMode: 'bearer',
		skillsWrite: true,
		cron: true,
		fs: true,
		sessions: true,
		version: '0.9.3',
		kbVaultPath: '/home/hermes/knowledge'
	}
};

export const hermesMirrorStatusOauthOnly = {
	...hermesMirrorStatus,
	lastStatus: 'partial',
	lastError: 'jobs: hermes_dashboard_auth_mode_unsupported',
	dashboard: {
		...hermesMirrorStatus.dashboard,
		authMode: 'oauth_only',
		skillsWrite: false,
		cron: false,
		fs: false,
		sessions: false
	}
};

/** `POST /v1/hermes/mirror/sync` — one more skill than before, so a spec can see the refresh. */
export const hermesMirrorStatusAfterSync = {
	...hermesMirrorStatus,
	lastSyncAt: NOW,
	skillsCount: 5
};

/** `GET /v1/hermes/mirror/jobs` — the live answer that feeds the /home Crons card. */
export const hermesMirrorJobs = {
	source: 'live',
	jobs: [
		{
			hermesJobID: 'hj-1',
			name: 'Nightly compile',
			schedule: '0 3 * * *',
			prompt: 'Compile the knowledge base.',
			paused: false,
			lastRunAt: EARLIER,
			nextRunAt: NOW
		},
		{
			hermesJobID: 'hj-2',
			name: 'Weekly review',
			schedule: '0 9 * * 1',
			paused: true
		}
	]
};

/** `GET /v1/hermes/artifacts` — images, files and links harvested from Hermes sessions, for /artifacts. */
export const hermesArtifacts = {
	artifacts: [
		{
			id: 'ha-1',
			kind: 'image',
			value: 'https://example.com/artifacts/diagram.png',
			href: 'https://example.com/artifacts/diagram.png',
			label: 'Architecture diagram',
			sessionID: 'sess-1',
			sessionTitle: 'Nightly compile',
			occurredAt: NOW
		},
		{
			id: 'ha-2',
			kind: 'link',
			value: 'https://example.com/post',
			href: 'https://example.com/post',
			label: 'Worth reading',
			sessionID: 'sess-2',
			sessionTitle: 'Weekly review',
			occurredAt: EARLIER
		}
	],
	nextCursor: null
};

/**
 * `PUT /v1/me/hermes/cron/config` — the 200 the server sends after it seals the
 * dashboard credentials *and* successfully lists cron jobs through them. That
 * list is the probe: getting this back is what proves the bearer was honoured.
 */
export const hermesCronConfigAccepted = {
	source: 'byo',
	jobs: [
		{
			id: 'hj-1',
			name: 'Nightly compile',
			schedule: '0 3 * * *',
			deliver: 'origin',
			lastRun: EARLIER,
			status: 'ok',
			mode: 'prompt'
		},
		{ id: 'hj-2', name: 'Weekly review', schedule: '0 9 * * 1', status: 'paused' }
	]
};

export const hermesGateways = {
	items: [
		{
			id: 'telegram',
			displayName: 'Telegram',
			iconSlug: 'telegram',
			description: 'Talk to Lumina from Telegram.',
			requiredFields: [{ key: 'botToken', label: 'Bot token', kind: 'secret', isRequired: true }],
			status: 'verified',
			hasConfig: true,
			verifiedAt: EARLIER
		},
		{
			id: 'discord',
			displayName: 'Discord',
			iconSlug: 'discord',
			description: 'Talk to Lumina from Discord.',
			requiredFields: [{ key: 'botToken', label: 'Bot token', kind: 'secret', isRequired: true }],
			status: 'not_configured',
			hasConfig: false
		}
	]
};

export const agentConnections = {
	connections: [
		{
			id: 'agent-1',
			name: 'Claude Code — laptop',
			clientKind: 'claude_code',
			tokenPrefix: 'lv_ac_9f2',
			createdAt: EARLIER,
			lastUsedAt: NOW
		}
	]
};

export const agentConnectionPreview = {
	kind: 'claude_code',
	url: 'https://api.luminavault.test/v1/mcp',
	token: 'lv_ac_9f2…',
	configLabel: '.mcp.json',
	configLang: 'json',
	config: '{\n  "mcpServers": {}\n}',
	safeLabel: null,
	safeLang: null,
	safe: null,
	export: null,
	safeNote: null,
	prompt: 'Add the LuminaVault MCP server to this project.'
};

export const improvementStatus = {
	settings: {
		enabled: true,
		curatorEnabled: true,
		intervalHours: 168,
		minimumIdleHours: 2,
		consolidate: true,
		pruneBuiltins: false,
		backupKeep: 5,
		soulReviewEnabled: true,
		reviewComplexSessions: true,
		soulReviewWindowDays: 14,
		soulReviewCooldownHours: 24,
		modelMode: 'economy'
	},
	availability: 'managed',
	economyModelAvailable: true,
	pendingChanges: 1,
	lastCuratorReviewAt: EARLIER,
	lastSoulReviewAt: EARLIER,
	nextReviewAt: '2026-01-22T08:00:00Z'
};

export const improvementRuns = {
	runs: [
		{
			id: 'imp-run-1',
			kind: 'curator',
			status: 'succeeded',
			trigger: 'weekly',
			dryRun: false,
			modelUsed: 'claude-haiku-5',
			reportMarkdown: 'Consolidated 4 memories.',
			actionsApplied: 4,
			actionsSkipped: 1,
			createdAt: EARLIER
		}
	]
};

export const improvementChanges = {
	changes: [
		{
			id: 'imp-change-1',
			kind: 'soul',
			state: 'pending',
			title: 'Tighten the voice section',
			summary: 'Drop two redundant sentences.',
			createdAt: EARLIER
		}
	]
};

export const improvementResources = {
	skills: [
		{
			name: 'daily-brief',
			title: 'Daily brief',
			kind: 'skill',
			state: 'active',
			pinned: true,
			curatorManaged: false,
			lastActivityAt: EARLIER
		}
	]
};

/**
 * `GET /v1/onboarding` — an account that has already been through everything.
 *
 * All-true is the deliberate default. `visible := loaded && !allDone &&
 * !dismissed` (docs/guided-start.md), so an all-true snapshot keeps the
 * Get-started card off `/home` for every spec that is not about it — which
 * matters more than it sounds, because while that card is visible the
 * breaking-news strip is suppressed and the composer moves down the page.
 * A spec that wants the card assigns `api.onboarding = { ...onboardingFresh }`.
 */
export const onboardingState = {
	signupCompleted: true,
	signupCompletedAt: '2026-01-02T09:00:00Z',
	emailVerifiedCompleted: true,
	emailVerifiedCompletedAt: '2026-01-02T09:05:00Z',
	soulConfiguredCompleted: true,
	soulConfiguredCompletedAt: '2026-01-02T09:10:00Z',
	firstCaptureCompleted: true,
	firstCaptureCompletedAt: '2026-01-02T09:20:00Z',
	firstKBCompileCompleted: true,
	firstKBCompileCompletedAt: '2026-01-02T09:25:00Z',
	firstQueryCompleted: true,
	firstQueryCompletedAt: '2026-01-02T09:30:00Z',
	brainConfiguredCompleted: true,
	brainConfiguredCompletedAt: '2026-01-02T09:15:00Z',
	/** The one two-way field; `null` means the guided card is not dismissed. */
	guidedStartDismissedAt: null as string | null
};

/**
 * A brand-new account: signed up and verified, but none of the three guided
 * latches set and nothing dismissed. This is the state the Get-started card
 * exists for.
 */
export const onboardingFresh = {
	signupCompleted: true,
	signupCompletedAt: '2026-01-02T09:00:00Z',
	emailVerifiedCompleted: true,
	emailVerifiedCompletedAt: '2026-01-02T09:05:00Z',
	soulConfiguredCompleted: false,
	firstCaptureCompleted: false,
	firstKBCompileCompleted: false,
	firstQueryCompleted: false,
	brainConfiguredCompleted: false,
	guidedStartDismissedAt: null as string | null
};

/**
 * `GET /v1/news/ticker` — a tenant that *has* installed the news-ticker
 * plugin. The table's default is a 404, which renders nothing at all; a spec
 * asserting that the Get-started card stands the strip down needs a strip that
 * would otherwise be there.
 */
export const newsTicker = {
	items: [
		{
			id: 'news-1',
			title: 'Second day of talks ends without a communiqué',
			url: 'https://example.com/talks',
			source: 'Reuters',
			sourceUrl: 'https://example.com',
			publishedAt: '2026-01-15T08:00:00Z'
		}
	],
	stale: false,
	generatedAt: '2026-01-15T09:00:00Z'
};

/**
 * A second vault, for the specs that care that `/v1/onboarding` is scoped by
 * `X-Vault-ID`. Not in `vaults` above: one vault is the shape every other spec
 * expects, and a picker that suddenly had two would change unrelated pages.
 */
export const TEAM_VAULT_ID = '22222222-2222-4222-8222-222222222223';

export const teamVault = {
	id: TEAM_VAULT_ID,
	teamID: '33333333-3333-4333-8333-333333333333',
	name: 'Acme',
	isPersonal: false,
	role: 'admin',
	canUseAI: true,
	archivedAt: null
};

/** Google Calendar — not linked, so the connections page offers Connect. */
export const calendarStatus = {
	connected: false,
	needsReauth: false
};

/** Settings → Connections — Gmail not linked; Calendar not linked either. */
export const gmailStatus = {
	connected: false,
	needsReauth: false,
	accountEmail: null,
	calendarConnected: false
};

/** Settings → Account — Google Drive never connected. */
export const driveBackupStatus = {
	enabled: false,
	intervalDays: 7,
	connected: false,
	needsReauth: false
};

/** Settings → Connections — no location fix kept for scheduled jobs. */
export const lastKnownLocation = { cached: false };

/** Agents page — the central agent, no BYO Hermes, no sessions yet. */
export const agentInstances = {
	instances: [
		{
			id: 'central',
			kind: 'central',
			name: 'LuminaVault agent',
			status: 'ok',
			profiles: [],
			platforms: ['app', 'web']
		}
	]
};

export const agentSessions = { sessions: [], errors: [] };

/**
 * `GET /v1/me/recap/period` — a finished March with every card, themes
 * written. Tags and the Space name are distinctive so a spec can assert they
 * never reach the share card.
 */
export const periodRecap = {
	period: 'month',
	year: 2026,
	month: 3,
	start: '2026-03-01',
	end: '2026-03-31',
	timezone: 'Europe/Lisbon',
	isComplete: true,
	available: true,
	order: [
		'intro',
		'captures',
		'peak',
		'rhythm',
		'topics',
		'chats',
		'skills',
		'streak',
		'achievements',
		'themes',
		'summary'
	],
	captures: {
		captures: 40,
		learned: 12,
		previousCaptures: 30,
		previousLearned: 10,
		series: Array.from({ length: 31 }, (_, i) => ({
			key: `2026-03-${String(i + 1).padStart(2, '0')}`,
			count: (i + 1) % 5
		})),
		byKind: [{ label: 'note', count: 30 }]
	},
	peak: {
		busiest: { key: '2026-03-14', count: 9 },
		weekdayCounts: [4, 6, 2, 8, 3, 9, 1],
		busiestWeekday: 6
	},
	rhythm: {
		hourCounts: Array.from({ length: 24 }, (_, h) => (h === 22 ? 9 : h === 9 ? 3 : 0)),
		peakHour: 22,
		persona: 'nightOwl'
	},
	topics: {
		topTags: [
			{ label: 'zebrafish', count: 14 },
			{ label: 'side_project', count: 6 }
		],
		topSpace: { label: 'Quokka Lab', count: 20 }
	},
	chats: { conversations: 5, messagesSent: 30, previousMessagesSent: 20 },
	skills: { runs: 8, topSkill: { label: 'daily-brief', count: 6 } },
	streak: {
		longestDays: 6,
		longestStart: '2026-03-10',
		longestEnd: '2026-03-15',
		activeDays: 18,
		totalDays: 31
	},
	achievements: {
		unlocked: 1,
		items: [{ key: 'first_week', title: 'First week', unlockedAt: '2026-03-08T10:00:00Z' }]
	},
	themes: {
		status: 'ready',
		headline: 'Night owl builder',
		sentence: 'You spent March building after dark.',
		themes: ['zebrafish'],
		fallbackSentence: 'A month of zebrafish and side_project.'
	},
	shareText: 'My March 2026 on LuminaVault: 52 memories.',
	generatedAt: '2026-04-01T09:00:00Z'
};

/* Community board. Enabled, with no profile yet: posting opens profile setup. */
export const communityMe = {
	enabled: true,
	postingEnabled: true,
	profile: null,
	termsVersionRequired: 1,
	isModerator: false
};

export const communityDaily = {
	id: '66666666-6666-4666-8666-66666666da11',
	parentId: null,
	title: 'What does your weekly review look like?',
	body: 'Share the one question you ask yourself every Friday.',
	author: { kind: 'ai', profileId: null, handle: null, displayName: null },
	isDailyPost: true,
	aiLabel: 'AI-generated · Daily Post',
	status: 'visible',
	replyCount: 0,
	reactionCount: 0,
	viewerReacted: false,
	isOwn: false,
	createdAt: '2026-10-20T06:00:00Z',
	lastActivityAt: '2026-10-20T06:00:00Z'
};

export const communityThreads = {
	items: [
		{
			id: '66666666-6666-4666-8666-666666667001',
			parentId: null,
			title: 'Tagging voice notes by project',
			body: 'I prefix every memo with the project name and let Spaces do the rest.',
			author: {
				kind: 'user',
				profileId: '77777777-7777-4777-8777-777777777001',
				handle: 'grace',
				displayName: 'Grace'
			},
			isDailyPost: false,
			aiLabel: null,
			status: 'visible',
			replyCount: 3,
			reactionCount: 0,
			viewerReacted: false,
			isOwn: false,
			createdAt: '2026-10-19T18:00:00Z',
			lastActivityAt: '2026-10-19T20:00:00Z'
		}
	],
	nextCursor: null
};

/* ── the daily brief + commitments (`/today/brief`, the Home row) ── */

/** `GET /v1/me/commitments?state=open` — the two the open-loops card names. */
export const openCommitments = [
	{
		id: 'commit-1',
		text: 'Send Ana the migration deck',
		state: 'open',
		surfacedCount: 1,
		dueAt: '2026-01-16T12:00:00Z',
		createdAt: '2026-01-12T09:00:00Z'
	},
	{
		id: 'commit-2',
		text: 'Book the dentist',
		state: 'open',
		surfacedCount: 2,
		createdAt: '2026-01-10T09:00:00Z'
	}
];

/** `GET /v1/me/commitments?state=done`. */
export const doneCommitments = [
	{
		id: 'commit-3',
		text: 'Renew the passport',
		state: 'done',
		surfacedCount: 3,
		createdAt: '2026-01-02T09:00:00Z',
		doneAt: '2026-01-09T09:00:00Z'
	}
];

/** `GET /v1/me/commitments?state=` by state; `all` is every list. */
export function commitmentsFor(state: string | null) {
	switch (state ?? 'open') {
		case 'open':
			return openCommitments;
		case 'done':
			return doneCommitments;
		case 'dropped':
			return [];
		default:
			return [...openCommitments, ...doneCommitments];
	}
}

/** `PATCH /v1/me/commitments/{id}` — the commitment in its new state. */
export function commitmentPatched(id: string, state: unknown) {
	const found = [...openCommitments, ...doneCommitments].find((item) => item.id === id);
	return {
		...(found ?? openCommitments[0]),
		id,
		state,
		doneAt: state === 'open' ? undefined : NOW
	};
}

/**
 * `GET /v1/me/brief` — four cards in the server's order, the last of a kind
 * this client has never heard of (it must render as an ordinary card).
 */
export const brief = {
	id: 'brief-2026-01-15',
	date: '2026-01-15',
	createdAt: EARLIER,
	endNote: "That's it for today.",
	cards: [
		{
			id: 'today',
			kind: 'today',
			title: 'Today',
			body: '- **10:00** Standup\n- **14:00** Design review',
			why: '2 events on your calendar',
			refs: [
				{ kind: 'event', id: 'ev-1' },
				{ kind: 'event', id: 'ev-2' }
			]
		},
		{
			id: 'openLoops',
			kind: 'openLoops',
			title: 'Open loops',
			body: '- Send Ana the migration deck\n- Book the dentist',
			why: 'You said you would',
			refs: [
				{ kind: 'commitment', id: 'commit-1' },
				{ kind: 'commitment', id: 'commit-2' }
			]
		},
		{
			id: 'toRevisit',
			kind: 'toRevisit',
			title: 'To revisit',
			body: 'The migration write-up is the through-line of this quarter.',
			why: 'You saved this 3 months ago',
			refs: [{ kind: 'memory', id: 'mem-1' }]
		},
		{
			id: 'other',
			kind: 'tides',
			title: 'Low tide at 4pm',
			body: 'Good for the coastal walk you mentioned.',
			why: 'From your morning skill',
			refs: []
		}
	]
};

/* ── Pre-meeting brief: "Next meeting" on /today, `/today?meeting=<id>` ── */

/** The one meeting the brief route answers for; anything else is a 404. */
export const MEETING_ID = '7f1c2a9e-0b6d-4c1e-9a3b-2d8e5f6a7b8c';

/**
 * Times are relative to the request, not `NOW`: the card picks an event that
 * starts in the next 12 hours of the browser's real clock.
 */
function minutesFromNow(minutes: number): string {
	return new Date(Date.now() + minutes * 60_000).toISOString();
}

export function calendarEvent(
	id: string,
	startsInMinutes: number,
	overrides: Record<string, unknown> = {}
) {
	return {
		id,
		source: 'apple_eventkit',
		externalID: `ek-${id}`,
		title: 'Design review with Ana',
		location: 'Room 4',
		startsAt: minutesFromNow(startsInMinutes),
		endsAt: minutesFromNow(startsInMinutes + 30),
		allDay: false,
		status: 'confirmed',
		...overrides
	};
}

/**
 * An all-day event and a cancelled one come first, as the server's
 * soonest-first list can have them; the card must look past both.
 */
export function upcomingCalendarEvents() {
	return {
		events: [
			calendarEvent('00000000-0000-4000-8000-0000000a11d4', -60, {
				title: 'Offsite',
				allDay: true
			}),
			calendarEvent('00000000-0000-4000-8000-00000000cc01', 10, {
				title: 'Cancelled sync',
				status: 'cancelled'
			}),
			calendarEvent(MEETING_ID, 40),
			calendarEvent('00000000-0000-4000-8000-0000000000b2', 180, { title: '1:1 with Ben' })
		]
	};
}

export function meetingBrief(related = meetingBriefMemories) {
	return {
		event: {
			id: MEETING_ID,
			title: 'Design review with Ana',
			startsAt: minutesFromNow(40),
			endsAt: minutesFromNow(70),
			location: 'Room 4',
			attendees: [{ name: 'Ana Ruiz', email: 'ana@example.com' }, { email: 'ben@example.com' }]
		},
		memories: related,
		why:
			related.length > 0
				? 'You mentioned Ana in 2 notes'
				: 'Nothing in your notes matches this meeting yet'
	};
}

export const meetingBriefMemories = [
	{
		id: 'mem-meet-1',
		snippet: 'Ana wants the onboarding flow to drop the second permission screen.',
		kind: 'preference',
		createdAt: NOW,
		similarity: 0.82
	},
	{
		id: 'mem-meet-2',
		snippet: 'Decided to ship the review queue before the share card.',
		kind: 'decision',
		createdAt: NOW,
		similarity: 0.74
	}
];
