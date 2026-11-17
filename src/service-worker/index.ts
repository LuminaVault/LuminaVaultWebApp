/**
 * Offline shell for the app.
 *
 * Two rules, and they matter more than the caching:
 *
 *  1. **Never cache the API — enforced as an allowlist, not a denylist.**
 *     Every `/v1/*` call carries a bearer token and returns another user's
 *     eyes-only data. A cache entry would outlive the session and could be
 *     served to the next person on a shared machine. A `startsWith('/v1/')`
 *     denylist alone is not enough: `src/lib/settings/api-base-url.ts` lets
 *     `lv.apiBaseUrl` be overridden to any well-formed `https` URL *with a
 *     path*, and that file's own doc comment treats a malicious override as
 *     a live token-exfil concern. An override of
 *     `https://<this origin>/api` turns bearer-scoped `/v1/...` calls into
 *     same-origin `/api/v1/...` requests a path-prefix check would miss.
 *     So the thing that actually decides what's cacheable is
 *     `request.destination`: only `document` / `style` / `script` / `image`
 *     / `font` requests are ever candidates below. An API call made via
 *     `fetch()` — including through an overridden base URL — has destination
 *     `''`, never one of those, and is therefore never a candidate no matter
 *     what path it lands on. The literal `/v1/` check stays too, belt and
 *     braces, but it is not the guarantee.
 *  2. **Network-first for navigation.** A cache-first shell would pin users to
 *     a stale build for a full deploy cycle; the app already assumes it can
 *     talk to a server it was built against.
 */

import { version } from '$app/env';
import { immutable } from '$app/manifest';
import { self as sw } from '$app/service-worker';

const CACHE = `lv-cache-${version}`;

/**
 * The app shell — the minimum needed to boot the client — and nothing else.
 *
 * `immutable` is every chunk Vite emitted, which includes every route's page
 * chunk plus every lazily-imported dependency (three.js, 3d-force-graph, ...).
 * Precaching all of it (`[...build, ...files]` under SvelteKit 2, the template
 * default this used to be) downloaded 245 entries / 9.01 MB on first load and
 * again after every deploy — including two 700KB+ chunks and 5.9 MB of
 * `static/` art (`icons` 4.1 MB, `brand` 1.8 MB) that most sessions never
 * touch. That directly undid `MiniForceGraph`'s `wantsHeavyScene()` gate,
 * which exists so a phone on `saveData` never fetches three.js in the first
 * place — the service worker fetched it anyway, unconditionally, at install.
 *
 * So: precache only the two entry chunks (`start`, `app` — required to boot
 * the router on every route) and the root layout node (`nodes/0`, plus its
 * stylesheet — the one node every route loads). That's ~175 KB. Everything
 * else — per-route chunks, lazy 3D/graph chunks, `static/` art — is left for
 * the network-first handler below to cache as it's actually requested. Do
 * **not** widen this back to `immutable` or add `assets` back in; that is the bug
 * this comment exists to prevent someone from re-introducing.
 */
// `immutable` paths are relative to the base path (`_app/immutable/...`), but
// the fetch handler matches absolute pathnames, so resolve them against the
// worker's scope — which is the base path — once, here.
const APP_SHELL = immutable
	.map(({ path }) => new URL(path, sw.registration.scope).pathname)
	.filter((path) => /\/entry\/|\/nodes\/0\.[^/]+\.(js|css)$|\/assets\/0\.[^/]+\.css$/.test(path));
const PRECACHE = new Set(APP_SHELL);

/** The allowlist that decides Rule 1. See the header comment. */
const CACHEABLE_DESTINATIONS = new Set(['document', 'style', 'script', 'image', 'font']);

sw.addEventListener('install', (event) => {
	event.waitUntil(
		(async () => {
			const cache = await caches.open(CACHE);
			// `cache.addAll` is all-or-nothing: one failed request (a flaky
			// network blip, a CDN hiccup) aborts the whole install silently and
			// the worker never activates, with nothing reporting why. Add each
			// shell entry independently so one failure doesn't sink the rest,
			// and log failures so they're at least visible in the console.
			const results = await Promise.allSettled(APP_SHELL.map((path) => cache.add(path)));
			for (const [i, result] of results.entries()) {
				if (result.status === 'rejected') {
					console.error(`[service-worker] failed to precache ${APP_SHELL[i]}:`, result.reason);
				}
			}
			await sw.skipWaiting();
		})()
	);
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		caches
			.keys()
			.then((keys) =>
				Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
			)
			.then(() => sw.clients.claim())
	);
});

sw.addEventListener('fetch', (event) => {
	const request = event.request;
	if (request.method !== 'GET') return;

	const url = new URL(request.url);
	if (url.origin !== sw.location.origin) return;
	// Rule 1, belt-and-braces half. Also covers the SSE stream paths, which
	// must never be buffered. The allowlist below is what actually decides.
	if (url.pathname.startsWith('/v1/')) return;
	// Rule 1, the guarantee. Not a static-asset request (a document, a
	// stylesheet, a script, an image, a font) → never touches the cache,
	// full stop — regardless of path, including one an overridden
	// `lv.apiBaseUrl` sent here.
	if (!CACHEABLE_DESTINATIONS.has(request.destination)) return;

	// Precached build output is content-hashed — safe to serve from cache first.
	if (PRECACHE.has(url.pathname)) {
		event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request)));
		return;
	}

	// Rule 2. Everything else that passed the allowlist above: network,
	// falling back to whatever we have.
	event.respondWith(
		fetch(request)
			.then((response) => {
				if (response.ok && response.type === 'basic') {
					const copy = response.clone();
					void caches.open(CACHE).then((cache) => cache.put(request, copy));
				}
				return response;
			})
			.catch(async () => {
				const hit = await caches.match(request);
				if (hit) return hit;
				throw new Error(`offline and ${url.pathname} is not cached`);
			})
	);
});
