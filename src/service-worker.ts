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

import { build, files, version } from '$service-worker';

const CACHE = `lv-cache-${version}`;
// `files` is everything under static/ — brand art, icons, robots.txt.
const PRECACHE = [...build, ...files];

const sw = self as unknown as ServiceWorkerGlobalScope;

sw.addEventListener('install', (event) => {
	event.waitUntil(
		caches
			.open(CACHE)
			.then((cache) => cache.addAll(PRECACHE))
			.then(() => sw.skipWaiting())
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
	if (PRECACHE.includes(url.pathname)) {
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
