/// <reference types="@sveltejs/kit" />
/**
 * Offline shell for the app.
 *
 * Two rules, and they matter more than the caching:
 *
 *  1. **Never cache the API.** Every `/v1/*` call carries a bearer token and
 *     returns another user's-eyes-only data. A cache entry would outlive the
 *     session and could be served to the next person on a shared machine.
 *     They are not same-origin in production anyway (the API is on
 *     `api.luminavault.fyi`), but the guard is explicit rather than incidental
 *     because `lv.apiBaseUrl` can point the client at its own origin.
 *  2. **Network-first for navigation.** A cache-first shell would pin users to
 *     a stale build for a full deploy cycle; the app already assumes it can
 *     talk to a server it was built against.
 */

import { build, version } from '$service-worker';

const CACHE = `lv-cache-${version}`;

/**
 * The app shell — the minimum needed to boot the client — and nothing else.
 *
 * `build` is every chunk Vite emitted, which includes every route's page
 * chunk plus every lazily-imported dependency (three.js, 3d-force-graph, ...).
 * Precaching all of it (`[...build, ...files]`, the SvelteKit template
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
 * **not** widen this back to `build` or add `files` back in; that is the bug
 * this comment exists to prevent someone from re-introducing.
 */
const APP_SHELL = build.filter((path) =>
	/\/entry\/|\/nodes\/0\.[^/]+\.(js|css)$|\/assets\/0\.[^/]+\.css$/.test(path)
);
const PRECACHE = new Set(APP_SHELL);

const sw = self as unknown as ServiceWorkerGlobalScope;

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches.open(CACHE).then(async (cache) => {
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
		})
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
	// Rule 1. Also covers the SSE stream paths, which must never be buffered.
	if (url.pathname.startsWith('/v1/')) return;

	// Precached build output is content-hashed — safe to serve from cache first.
	if (PRECACHE.has(url.pathname)) {
		event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request)));
		return;
	}

	// Rule 2. Everything else: network, falling back to whatever we have.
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

export {};
