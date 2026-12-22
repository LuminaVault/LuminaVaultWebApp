// Which REST routes each page reads, for tracking parity with the iOS client.
//
// This is documentation, not behaviour. It used to live as an `endpoints`
// array on every `PageHeader` call site, which meant the strings shipped to
// users — `/insights` printed `POST /v1/insights/{id}/dismiss` under its
// title. Gating the *render* on `dev` was not enough: the arrays were still
// props, so they stayed in the bundle as data.
//
// Keeping the whole map in one module behind a single `dev` check means the
// import is dead code in a production build and rollup drops it. The build
// check is `bun run build && grep -r "POST /v1" .svelte-kit/output/client`,
// which must return nothing.

/** Route pathname → the REST routes that page reads. */
export const pageEndpoints: Record<string, string[]> = {
	'/insights': [
		'GET /v1/insights',
		'GET /v1/insights/synthesis/latest',
		'POST /v1/insights/{id}/dismiss'
	],
	'/today': [
		'GET /v1/me/today',
		'GET /v1/skills/outputs',
		'GET /v1/me/resurface',
		'POST /v1/memory/{id}/review',
		'GET /v1/me/learned',
		'PATCH /v1/memory/{id}',
		'POST /v1/me/improvement/changes/{id}/approve',
		'POST /v1/me/improvement/changes/{id}/reject',
		'GET /v1/calendar/events',
		'GET /v1/calendar/events/{id}/brief'
	],
	'/today/brief': [
		'GET /v1/me/brief',
		'POST /v1/me/brief/{briefId}/cards/{cardId}/feedback',
		'GET /v1/me/commitments',
		'PATCH /v1/me/commitments/{id}'
	],
	'/today/achievements': ['GET /v1/achievements', 'GET /v1/achievements/recent'],
	'/today/health': ['GET /v1/health', 'GET /v1/health/daily'],
	'/tasks': [
		'GET /v1/todos',
		'POST /v1/todos',
		'PATCH /v1/todos/{id}',
		'DELETE /v1/todos/{id}',
		'GET /v1/projects',
		'GET /v1/reminders'
	],
	'/visual-search': ['POST /v1/vision/search'],
	'/reflect': ['POST /v1/skills/{name}/run'],
	'/memos': ['GET /v1/memos', 'POST /v1/memos'],
	'/skills': ['GET /v1/skills', 'PATCH /v1/skills/{name}', 'GET /v1/skills/{name}/runs'],
	'/memories': [
		'GET /v1/memory',
		'POST /v1/memory/search',
		'GET /v1/memory/{id}/lineage',
		'GET /v1/memory/{id}/related',
		'POST /v1/memory/{id}/review'
	],
	'/vault': ['GET /v1/vault/files', 'GET /v1/vault/files/{path}', 'GET /v1/vault/export'],
	'/import': [
		'POST /v1/ingestions',
		'PUT /v1/ingestions/{batchID}/items/{itemID}/chunks/{index}',
		'GET /v1/ingestions'
	],
	'/settings/plugins': [
		'GET /v1/plugins/catalog',
		'GET /v1/plugins/installs',
		'POST /v1/plugins/installs'
	],
	'/settings/self-improvement': [
		'GET/PUT /v1/me/improvement',
		'POST /v1/me/improvement/curator/runs',
		'POST /v1/me/improvement/soul/reviews'
	],
	'/settings/notifications': ['GET /v1/me/apns-categories', 'PUT /v1/me/apns-categories'],
	'/settings/soul': ['GET /v1/soul', 'PUT /v1/soul', 'DELETE /v1/soul'],
	'/settings/data-access': ['GET /v1/apple/consent', 'PUT /v1/apple/consent']
};
