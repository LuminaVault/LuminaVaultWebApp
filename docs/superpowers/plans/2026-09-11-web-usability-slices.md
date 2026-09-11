# Web Usability Slices Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the four non-deploy gaps that stand between `LuminaVaultWebApp` and a stranger using it: session persistence + installability, the missing account surfaces (billing, deletion, export), CI that actually catches regressions, and the bundle weight on the first page a user lands on.

**Architecture:** No new frameworks, no re-architecture. Four independent slices against the existing SvelteKit 5 (runes) + Tailwind 4 + Cloudflare Workers app. Every new page follows the established `SettingsSection` + view-model pattern and reads the already-generated OpenAPI types. Two new files gain their own responsibility (`src/lib/settings/billing.svelte.ts`, `src/lib/settings/account.svelte.ts`) rather than putting fetch logic in components; everything else is a surgical edit to a file that already owns that concern.

**Tech Stack:** SvelteKit 2.63 / Svelte 5 runes, Tailwind 4, `@sveltejs/adapter-cloudflare`, Vitest 4 (three projects: `client` browser, `server` node, `storybook`), Playwright 1.60, bun in CI, `openapi-typescript`-generated `src/lib/types/generated/api.d.ts`.

**Spec:** `../../../../audit/AUDIT-2026-09-02.md` — the "Web" section (findings W-04, W-06, W-07, W-09, W-18) and `marketing-plan-2026-09-launch.md` §1 P0 #7–#9. Executors read both.

## Global Constraints

- **Never invent endpoints or DTO fields.** Every path and field used here exists in `src/lib/types/generated/api.d.ts`. If the contract looks wrong, extend `LuminaVaultServer/Sources/AppAPI/openapi.yaml` and regenerate with `npm run gen:api` — do not hand-write a type.
- **camelCase on the wire.** `ApiClient` encodes through `encodeHvJson` / decodes through `decodeHvJson`. Do not add `convertToSnakeCase` anywhere.
- **Do not use `EventSource`** for any POST stream. Not relevant to these tasks, but it is the standing rule.
- **`PUBLIC_*` env vars are baked into the client bundle at build time and are not secret.** Any new one must be added to `.env.example`, `README.md`, `.github/workflows/ci.yml` and `.github/workflows/deploy.yml` (both jobs) in the same commit.
- **CSP is defined twice** and the two must stay in sync: `src/hooks.server.ts:44-55` (authoritative, env-derived) and `_headers:14` (static-asset fallback, hardcoded prod hosts).
- **Do not touch `src/lib/brand/legal.ts`.** The `{{LEGAL_ENTITY}}` placeholder at `:39` is owner-blocked pending the registered entity name.
- **Do not change `wrangler.jsonc` routes or the deploy workflow's Cloudflare steps.** The deploy failure is an expired `CLOUDFLARE_API_TOKEN` plus a zone still on Namecheap — both owner actions, outside this plan.
- Commands are `bun run …` in CI and `npm run …` in the README today; Task 10 makes them consistent. Until then use whichever the file you are editing already uses.
- Run `npm run check` (0 errors expected; 7 pre-existing warnings are acceptable) and `npm run lint` before every commit.

---

## File Structure

**Slice 1 — stranger path**

| File                                                                                                 | Responsibility                                                                                                             |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/stores/session.svelte.ts` (modify)                                                          | Owns token persistence. Gains a `localStorage`-first read with a one-time `sessionStorage` migration.                      |
| `src/lib/stores/session.storage.test.ts` (create)                                                    | Locks the storage contract: where the refresh token is written, that MFA stays per-tab, that migration drains the old key. |
| `e2e/fixtures/app.ts`, `e2e/fixtures/api-mock.ts`, `e2e/register.e2e.ts` (modify)                    | Seed and clear the token from its new home.                                                                                |
| `static/manifest.webmanifest` (create)                                                               | PWA identity + icons.                                                                                                      |
| `static/icons/pwa-192.png`, `static/icons/pwa-512.png`, `static/icons/pwa-maskable-512.png` (create) | Manifest icons, derived from `static/brand/mascot_premium_1.png`.                                                          |
| `src/service-worker.ts` (create)                                                                     | SvelteKit-native SW: precache the build, network-first navigation, never cache `/v1/*`.                                    |
| `src/app.html` (modify)                                                                              | `<link rel="manifest">` + `theme-color`.                                                                                   |
| `src/lib/brand/site.ts` (create)                                                                     | One source of truth for the canonical origin and the og:image path.                                                        |
| `src/routes/+layout.svelte` (modify)                                                                 | Canonical link + absolute `og:image` / `twitter:image`.                                                                    |
| `src/routes/sitemap.xml/+server.ts` (create)                                                         | Prerendered sitemap over the public routes × locales.                                                                      |
| `static/robots.txt` (modify)                                                                         | Point at the sitemap.                                                                                                      |

**Slice 2 — account surfaces**

| File                                                      | Responsibility                                                               |
| --------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `src/lib/api/client.ts` (modify)                          | Gains `requestBlob` — the ZIP export has no JSON path today.                 |
| `src/lib/api/client.blob.test.ts` (create)                | Locks `requestBlob` auth headers + error mapping.                            |
| `src/lib/vault/export.ts` (create)                        | Turns the export response into a browser download; owns the filename.        |
| `src/lib/vault/export.test.ts` (create)                   | Filename derivation + object-URL lifecycle.                                  |
| `src/routes/(app)/vault/+page.svelte` (modify)            | "Export vault" button in the page header.                                    |
| `src/lib/settings/billing.svelte.ts` (create)             | Billing view model: fetch `GET /v1/auth/me/billing`, derive the human label. |
| `src/lib/settings/billing.test.ts` (create)               | Label + enforcement copy per tier.                                           |
| `src/routes/(app)/settings/billing/+page.svelte` (create) | Plan page. Read-only; states plainly that purchase happens on iOS.           |
| `src/lib/settings/account.svelte.ts` (create)             | Account view model: typed confirmation + `DELETE /v1/account`.               |
| `src/lib/settings/account.test.ts` (create)               | Guards that deletion cannot fire without an exact-match confirmation.        |
| `src/routes/(app)/settings/account/+page.svelte` (create) | Account page: email/username, export link, delete-account flow.              |
| `src/lib/settings/sections.ts` (modify)                   | Registers both pages so they are reachable from sidebar + overview.          |
| `e2e/account.e2e.ts` (create)                             | Billing renders, deletion needs confirmation, export triggers a download.    |

**Slice 3 — CI hardening**

| File                                                     | Responsibility                                                   |
| -------------------------------------------------------- | ---------------------------------------------------------------- |
| `playwright.config.ts` (modify)                          | Skip the rebuild when the caller already built.                  |
| `.github/workflows/ci.yml` (modify)                      | Run e2e against the build the job already produced.              |
| `e2e/bundle-budget.e2e.ts` (create)                      | Gzipped size ceilings on the landing entry and the `/home` node. |
| `package-lock.json`, `src/lib/vitest-examples/` (delete) | Duplicate lockfile and scaffold tests.                           |
| `.gitignore`, `README.md`, `package.json` (modify)       | bun is the one package manager.                                  |

**Slice 4 — bundle weight**

| File                                                          | Responsibility                                                                 |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `src/lib/components/dashboard/DashboardChart.svelte` (modify) | chart.js moves behind a dynamic import.                                        |
| `src/lib/components/brain/MiniForceGraph.svelte` (modify)     | three.js loads only when visible, on a device that wants it.                   |
| `src/lib/chat/markdown.ts` (modify)                           | `sanitize-html` → `dompurify`, with a hard failure when no DOM is present.     |
| `src/lib/chat/markdown.test.ts` (modify)                      | Runs under jsdom; gains an `isSupported` regression test.                      |
| `src/lib/components/chat/MarkdownContent.svelte` (modify)     | Comment names the real sanitizer.                                              |
| `src/hooks.server.ts` (modify)                                | Same — the CSP comment claims DOMPurify today and is wrong.                    |
| `package.json` (modify)                                       | Drop `sanitize-html` + `@types/sanitize-html`; add `jsdom` as a devDependency. |

---

## Task 1: Refresh token survives a new tab

The refresh token lives in `sessionStorage`, which is per-tab. Opening any app link in a second tab, or reopening the browser, lands on `/login` with no explanation. This is the first thing a stranger hits after signing up.

**Files:**

- Modify: `src/lib/stores/session.svelte.ts:18,38-42,88-93,129-131,283-286,360-363`
- Test: `src/lib/stores/session.storage.test.ts` (create)
- Modify: `e2e/fixtures/app.ts:49-79`, `e2e/fixtures/api-mock.ts:1-22`, `e2e/register.e2e.ts:20-30`

**Interfaces:**

- Consumes: nothing from earlier tasks.
- Produces: `readPersistedRefreshToken(): string | null`, `persistRefreshToken(token: string | null): void`, and the exported constant `REFRESH_STORAGE_KEY = 'lv_refresh_token'` — all from `src/lib/stores/session.svelte.ts`. Task 12's e2e fixtures depend on the key name being unchanged.

- [ ] **Step 1: Write the failing test**

Create `src/lib/stores/session.storage.test.ts`:

```ts
/**
 * Where the refresh token lives.
 *
 * It used to live in `sessionStorage`, which is per-tab: a stranger who
 * opened a second tab — or closed the browser and came back — was silently
 * signed out (audit W-04). It lives in `localStorage` now. The MFA challenge
 * deliberately stays per-tab: it is a seconds-long handoff inside one flow,
 * and widening it would let a stale challenge leak into a new tab.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

// The `server` vitest project runs in node, where `browser` is false and every
// storage function would be a no-op. These tests are about what the browser
// path does, so it is forced on.
vi.mock('$app/environment', () => ({ browser: true }));

import {
	MIGRATION_SOURCE_KEY,
	REFRESH_STORAGE_KEY,
	persistRefreshToken,
	readPersistedRefreshToken
} from './session.svelte';

class MemoryStorage implements Storage {
	private map = new Map<string, string>();
	get length() {
		return this.map.size;
	}
	clear() {
		this.map.clear();
	}
	getItem(key: string) {
		return this.map.get(key) ?? null;
	}
	key(index: number) {
		return [...this.map.keys()][index] ?? null;
	}
	removeItem(key: string) {
		this.map.delete(key);
	}
	setItem(key: string, value: string) {
		this.map.set(key, value);
	}
}

beforeEach(() => {
	vi.stubGlobal('localStorage', new MemoryStorage());
	vi.stubGlobal('sessionStorage', new MemoryStorage());
});

describe('refresh token persistence', () => {
	it('writes the refresh token to localStorage, not sessionStorage', () => {
		persistRefreshToken('refresh-abc');
		expect(localStorage.getItem(REFRESH_STORAGE_KEY)).toBe('refresh-abc');
		expect(sessionStorage.getItem(REFRESH_STORAGE_KEY)).toBeNull();
	});

	it('clears both stores when signing out', () => {
		sessionStorage.setItem(MIGRATION_SOURCE_KEY, 'stale-from-an-old-tab');
		persistRefreshToken('refresh-abc');
		persistRefreshToken(null);
		expect(localStorage.getItem(REFRESH_STORAGE_KEY)).toBeNull();
		expect(sessionStorage.getItem(MIGRATION_SOURCE_KEY)).toBeNull();
	});

	it('migrates a token left in sessionStorage by the previous build', () => {
		sessionStorage.setItem(MIGRATION_SOURCE_KEY, 'refresh-from-old-build');
		expect(readPersistedRefreshToken()).toBe('refresh-from-old-build');
		// Migration is a move, not a copy: the tab-scoped copy must not linger.
		expect(localStorage.getItem(REFRESH_STORAGE_KEY)).toBe('refresh-from-old-build');
		expect(sessionStorage.getItem(MIGRATION_SOURCE_KEY)).toBeNull();
	});

	it('prefers the localStorage value when both exist', () => {
		localStorage.setItem(REFRESH_STORAGE_KEY, 'current');
		sessionStorage.setItem(MIGRATION_SOURCE_KEY, 'stale');
		expect(readPersistedRefreshToken()).toBe('current');
	});

	it('returns null when nothing is stored', () => {
		expect(readPersistedRefreshToken()).toBeNull();
	});
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:unit -- --run src/lib/stores/session.storage.test.ts`
Expected: FAIL — `does not provide an export named 'readPersistedRefreshToken'`.

- [ ] **Step 3: Write minimal implementation**

In `src/lib/stores/session.svelte.ts`, replace line 18:

```ts
const REFRESH_STORAGE_KEY = 'lv_refresh_token';
```

with:

```ts
/**
 * The refresh token's home. `localStorage`, not `sessionStorage`: the token is
 * what turns a cold tab into a signed-in one, and a per-tab token meant every
 * new tab and every browser restart dead-ended at /login (audit W-04).
 *
 * The exfiltration argument for `sessionStorage` does not survive contact with
 * the threat model here — an injected script runs in the tab that already holds
 * a live access token, so the CSP `connect-src` allowlist in `src/hooks.server.ts`
 * is the control that matters, not the storage bucket.
 */
export const REFRESH_STORAGE_KEY = 'lv_refresh_token';

/**
 * The same key under `sessionStorage`, read once so a user who is mid-session
 * on the previous build is not signed out by this change shipping.
 * Remove this and `migrateLegacyRefreshToken` once the deploy is a few weeks old.
 */
export const MIGRATION_SOURCE_KEY = REFRESH_STORAGE_KEY;

/** Reads the persisted refresh token, draining the pre-migration location. */
export function readPersistedRefreshToken(): string | null {
	if (!browser) return null;
	try {
		const current = localStorage.getItem(REFRESH_STORAGE_KEY);
		if (current) return current;
		const legacy = sessionStorage.getItem(MIGRATION_SOURCE_KEY);
		if (!legacy) return null;
		localStorage.setItem(REFRESH_STORAGE_KEY, legacy);
		sessionStorage.removeItem(MIGRATION_SOURCE_KEY);
		return legacy;
	} catch {
		// Private mode / blocked site data: behave like a signed-out visitor.
		return null;
	}
}

/** Writes the refresh token, or clears it from both stores when null. */
export function persistRefreshToken(token: string | null): void {
	if (!browser) return;
	try {
		if (token) {
			localStorage.setItem(REFRESH_STORAGE_KEY, token);
		} else {
			localStorage.removeItem(REFRESH_STORAGE_KEY);
		}
		sessionStorage.removeItem(MIGRATION_SOURCE_KEY);
	} catch {
		// Nothing to do — the in-memory session still works for this tab.
	}
}
```

Then replace the five call sites in the same file:

`:38-42` (constructor):

```ts
	constructor() {
		if (browser) {
			this.refreshToken = readPersistedRefreshToken();
			this.mfaChallengeId = sessionStorage.getItem(MFA_CHALLENGE_STORAGE_KEY);
		}
	}
```

`:88-93` (`hydrateFromStorage`):

```ts
	hydrateFromStorage(): void {
		if (!browser || this.isHydrated) return;
		this.refreshToken = readPersistedRefreshToken();
		this.mfaChallengeId = sessionStorage.getItem(MFA_CHALLENGE_STORAGE_KEY);
		this.isHydrated = true;
	}
```

`:129-131` (inside `handleAuthSuccess`):

```ts
if (browser) {
	persistRefreshToken(this.refreshToken);
}
```

`:283-286` (inside `refreshIfNeeded`):

```ts
const token = this.refreshToken ?? readPersistedRefreshToken();
if (!token) throw APIError.unauthorized();
```

`:360-363` (inside `clearLocalSession`):

```ts
if (browser) {
	persistRefreshToken(null);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:unit -- --run src/lib/stores/session.storage.test.ts`
Expected: PASS, 5 tests.

Then the full suite, because `src/lib/stores/session.auth.test.ts` already exercises this store:
Run: `npm run test:unit -- --run`
Expected: PASS.

- [ ] **Step 5: Update the e2e fixtures to seed the new location**

In `e2e/fixtures/app.ts:55`, replace:

```ts
sessionStorage.setItem('lv_refresh_token', refreshToken);
```

with:

```ts
localStorage.setItem('lv_refresh_token', refreshToken);
```

and update the comment two lines above it to read:

```ts
// `SessionStore` reads this in its constructor and again in
// `hydrateFromStorage()`; it is the only thing standing between a
// cold tab and an authenticated one. `localStorage` since the
// W-04 fix — a per-tab token signed users out on every new tab.
```

In `e2e/register.e2e.ts:22-28`, replace the init script body:

```ts
await page.addInitScript(() => {
	try {
		localStorage.removeItem('lv_refresh_token');
		sessionStorage.removeItem('lv_refresh_token');
	} catch {
		// about:blank has no storage; nothing to undo there.
	}
});
```

In `e2e/fixtures/api-mock.ts`, update the doc comment at lines 9-11:

```
 *  1. a refresh token in `localStorage` under `lv_refresh_token`, which is
 *     what `SessionStore.bootstrap()` looks for (see
 *     `src/lib/stores/session.svelte.ts`), and
```

- [ ] **Step 6: Run the e2e suite**

Run: `npm run test:e2e`
Expected: PASS — the existing specs plus `register.e2e.ts`. A cold run builds first and takes ~6 minutes.

- [ ] **Step 7: Commit**

```bash
git add src/lib/stores/session.svelte.ts src/lib/stores/session.storage.test.ts \
        e2e/fixtures/app.ts e2e/fixtures/api-mock.ts e2e/register.e2e.ts
git commit -m "fix(session): keep the refresh token across tabs and restarts

sessionStorage is per-tab, so opening any app link in a second tab or
reopening the browser dropped the user at /login with no explanation
(audit W-04). Moves the token to localStorage and drains the old key
once so nobody mid-session is signed out by this shipping."
```

---

## Task 2: Installable PWA

`README.md:3` calls this app a PWA. There is no manifest, no service worker, and no app icon — the claim is false and the app cannot be added to a home screen.

**Files:**

- Create: `static/manifest.webmanifest`, `static/icons/pwa-192.png`, `static/icons/pwa-512.png`, `static/icons/pwa-maskable-512.png`, `src/service-worker.ts`
- Modify: `src/app.html:5-17`

**Interfaces:**

- Consumes: nothing.
- Produces: a service worker registered by SvelteKit at `/service-worker.js`; `static/manifest.webmanifest` served at `/manifest.webmanifest`.

- [ ] **Step 1: Generate the icons**

`static/brand/mascot_premium_1.png` is 1024×1024 and is the mark used in the app shell. Derive the three manifest sizes from it. The maskable variant needs safe-zone padding — Android crops to a circle inscribed in 80% of the canvas, so the mark is scaled to 512 × 0.8 = 410px and padded back out to 512px on the `#070D1E` background.

```bash
cd LuminaVaultWebApp
sips -z 192 192 static/brand/mascot_premium_1.png --out static/icons/pwa-192.png
sips -z 512 512 static/brand/mascot_premium_1.png --out static/icons/pwa-512.png
sips -z 410 410 static/brand/mascot_premium_1.png --out /tmp/lv-maskable-inner.png
sips -p 512 512 --padColor 070D1E /tmp/lv-maskable-inner.png --out static/icons/pwa-maskable-512.png
```

Verify all three:

```bash
for f in static/icons/pwa-192.png static/icons/pwa-512.png static/icons/pwa-maskable-512.png; do
  printf '%-45s ' "$f"; sips -g pixelWidth -g pixelHeight "$f" | tail -2 | tr -d '\n'; echo
done
```

Expected: 192×192, 512×512, 512×512.

- [ ] **Step 2: Write the manifest**

Create `static/manifest.webmanifest`. `#070D1E` is `--lv-background-base` from `src/lib/theme/palette.css:6`; `#00D4FF` is the cyanGold primary.

```json
{
	"name": "LuminaVault",
	"short_name": "LuminaVault",
	"description": "A vault that remembers. Agents that act.",
	"id": "/",
	"start_url": "/home",
	"scope": "/",
	"display": "standalone",
	"orientation": "any",
	"background_color": "#070D1E",
	"theme_color": "#070D1E",
	"categories": ["productivity", "utilities"],
	"icons": [
		{ "src": "/icons/pwa-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
		{ "src": "/icons/pwa-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
		{
			"src": "/icons/pwa-maskable-512.png",
			"sizes": "512x512",
			"type": "image/png",
			"purpose": "maskable"
		}
	],
	"shortcuts": [
		{ "name": "Think", "url": "/chat" },
		{ "name": "Today", "url": "/today" },
		{ "name": "Vault", "url": "/vault" }
	]
}
```

- [ ] **Step 3: Link it from the document head**

In `src/app.html`, insert after the `text-scale` meta at line 9:

```html
<link rel="manifest" href="/manifest.webmanifest" />
<meta name="theme-color" content="#070D1E" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
<link rel="apple-touch-icon" href="/icons/pwa-192.png" />
```

- [ ] **Step 4: Write the service worker**

Create `src/service-worker.ts`. SvelteKit compiles this automatically when the file exists and registers it on the client; `$service-worker` supplies the build manifest.

```ts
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
```

- [ ] **Step 5: Verify the build emits the worker and the check passes**

Run: `npm run check`
Expected: 0 errors.

Run: `npm run build && ls .svelte-kit/cloudflare/service-worker.js .svelte-kit/cloudflare/manifest.webmanifest`
Expected: both files listed.

- [ ] **Step 6: Verify the manifest is valid and the icons resolve**

```bash
npm run preview &
sleep 15
curl -s -o /dev/null -w 'manifest %{http_code} %{content_type}\n' http://localhost:4173/manifest.webmanifest
curl -s -o /dev/null -w 'sw       %{http_code} %{content_type}\n' http://localhost:4173/service-worker.js
curl -s -o /dev/null -w 'icon192  %{http_code}\n' http://localhost:4173/icons/pwa-192.png
curl -s http://localhost:4173/manifest.webmanifest | python3 -m json.tool > /dev/null && echo 'manifest parses'
kill %1
```

Expected: `200` for all three, `manifest parses`.

- [ ] **Step 7: Commit**

```bash
git add static/manifest.webmanifest static/icons/pwa-*.png src/service-worker.ts src/app.html
git commit -m "feat(pwa): manifest, icons and an offline shell

README called this a PWA; there was no manifest, no service worker and
no app icon, so it could not be installed. Network-first for navigation
so a deploy is never pinned behind a stale cache, and /v1/* is never
cached at all — those responses are bearer-scoped."
```

---

## Task 3: Canonical URL, absolute og:image, sitemap

Link previews resolve `og:image` against the page URL, and a relative path breaks every share. There is also no sitemap, and `robots.txt` does not point at one.

**Files:**

- Create: `src/lib/brand/site.ts`, `src/routes/sitemap.xml/+server.ts`
- Modify: `src/routes/+layout.svelte:1-24`, `static/robots.txt`, `.env.example`, `README.md`, `.github/workflows/ci.yml`, `.github/workflows/deploy.yml`
- Test: `src/lib/brand/site.test.ts` (create)

**Interfaces:**

- Consumes: nothing.
- Produces: `siteOrigin(): string` and `absoluteUrl(path: string): string` from `src/lib/brand/site.ts`; the env var `PUBLIC_SITE_URL`.

- [ ] **Step 1: Write the failing test**

Create `src/lib/brand/site.test.ts`:

```ts
/**
 * The canonical origin. `og:image` is resolved by crawlers against the page
 * URL, so a relative path silently breaks every link preview — and the value
 * differs per environment, which is exactly the kind of thing that is wrong
 * in production and right in dev.
 */

import { describe, expect, it } from 'vitest';
import { absoluteUrl, normalizeOrigin } from './site';

describe('normalizeOrigin', () => {
	it('strips a trailing slash', () => {
		expect(normalizeOrigin('https://app.luminavault.fyi/')).toBe('https://app.luminavault.fyi');
	});

	it('keeps a bare origin unchanged', () => {
		expect(normalizeOrigin('https://app.luminavault.fyi')).toBe('https://app.luminavault.fyi');
	});

	it('reduces a URL with a path to its origin', () => {
		expect(normalizeOrigin('https://app.luminavault.fyi/home?x=1')).toBe(
			'https://app.luminavault.fyi'
		);
	});

	it('falls back to the production origin when the value is empty or junk', () => {
		expect(normalizeOrigin('')).toBe('https://app.luminavault.fyi');
		expect(normalizeOrigin('not a url')).toBe('https://app.luminavault.fyi');
	});
});

describe('absoluteUrl', () => {
	it('joins a root-relative path onto the origin', () => {
		expect(absoluteUrl('/brand/hermie-hero.png')).toMatch(
			/^https?:\/\/[^/]+\/brand\/hermie-hero\.png$/
		);
	});

	it('does not double the slash', () => {
		expect(absoluteUrl('/privacy')).not.toContain('//privacy');
	});

	it('returns an already-absolute URL untouched', () => {
		expect(absoluteUrl('https://example.com/a.png')).toBe('https://example.com/a.png');
	});
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:unit -- --run src/lib/brand/site.test.ts`
Expected: FAIL — `Failed to resolve import "./site"`.

- [ ] **Step 3: Write minimal implementation**

Create `src/lib/brand/site.ts`:

```ts
import { env } from '$env/dynamic/public';

/**
 * Where this deployment lives. Crawlers resolve `og:image` against the page
 * URL, so the image reference has to be absolute, and the value is per
 * environment — staging must not advertise the production origin.
 *
 * `$env/dynamic/public` rather than `static`: it is read on the server during
 * SSR and the sitemap route, and a missing value must degrade rather than
 * fail the build.
 */
const PRODUCTION_ORIGIN = 'https://app.luminavault.fyi';

/** The origin of `value`, or the production origin when it is empty or unparseable. */
export function normalizeOrigin(value: string | undefined | null): string {
	if (!value) return PRODUCTION_ORIGIN;
	try {
		return new URL(value).origin;
	} catch {
		return PRODUCTION_ORIGIN;
	}
}

/** This deployment's canonical origin, no trailing slash. */
export function siteOrigin(): string {
	return normalizeOrigin(env.PUBLIC_SITE_URL);
}

/** `path` as an absolute URL. An input that is already absolute passes through. */
export function absoluteUrl(path: string): string {
	if (/^https?:\/\//i.test(path)) return path;
	return `${siteOrigin()}${path.startsWith('/') ? path : `/${path}`}`;
}

/** The share image. 1200×630 is the size every major crawler crops to. */
export const OG_IMAGE_PATH = '/brand/hermie-hero.png';
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:unit -- --run src/lib/brand/site.test.ts`
Expected: PASS, 7 tests.

- [ ] **Step 5: Emit the tags from the root layout**

In `src/routes/+layout.svelte`, add to the imports after line 9:

```ts
import { OG_IMAGE_PATH, absoluteUrl } from '$lib/brand/site';
```

and replace line 21:

```svelte
<svelte:head><link rel="icon" href={favicon} /></svelte:head>
```

with:

```svelte
<svelte:head>
	<link rel="icon" href={favicon} />
	<link rel="canonical" href={absoluteUrl(page.url.pathname)} />
	<meta property="og:url" content={absoluteUrl(page.url.pathname)} />
	<meta property="og:image" content={absoluteUrl(OG_IMAGE_PATH)} />
	<meta name="twitter:image" content={absoluteUrl(OG_IMAGE_PATH)} />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>
```

`page` is already imported at line 3.

- [ ] **Step 6: Add the sitemap route**

Create `src/routes/sitemap.xml/+server.ts`:

```ts
import { locales } from '$lib/paraglide/runtime';
import { siteOrigin } from '$lib/brand/site';

export const prerender = true;

/**
 * Only the routes a signed-out crawler can actually fetch. Everything under
 * `(app)` bounces to /login, and listing it would spend crawl budget on
 * redirects.
 */
const PUBLIC_PATHS = ['/', '/register', '/login', '/privacy', '/terms'];

export function GET() {
	const origin = siteOrigin();
	const urls = PUBLIC_PATHS.flatMap((path) =>
		locales.map((locale) => {
			// The default locale is served unprefixed; the others carry /<locale>.
			const prefix = locale === locales[0] ? '' : `/${locale}`;
			const loc = `${origin}${prefix}${path === '/' ? '' : path}` || `${origin}/`;
			return `\t<url>\n\t\t<loc>${loc}</loc>\n\t\t<changefreq>weekly</changefreq>\n\t</url>`;
		})
	).join('\n');

	return new Response(
		`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
		{ headers: { 'Content-Type': 'application/xml' } }
	);
}
```

- [ ] **Step 7: Point robots.txt at it**

Read `static/robots.txt` first, then append (keeping whatever is already there):

```
Sitemap: https://app.luminavault.fyi/sitemap.xml
```

- [ ] **Step 8: Register the new env var everywhere**

Append to `.env.example`:

```env

# Canonical origin of this deployment. Used for <link rel=canonical>, og:image
# and the sitemap. Empty falls back to https://app.luminavault.fyi.
PUBLIC_SITE_URL=http://localhost:5173
```

In `.github/workflows/ci.yml`, add `PUBLIC_SITE_URL: https://app-staging.luminavault.fyi` to the `env:` block of the `bun run check`, `Build` and `bun run test:unit` steps (three places, each alongside the existing `PUBLIC_API_BASE_URL`).

In `.github/workflows/deploy.yml`, add `PUBLIC_SITE_URL: https://app-staging.luminavault.fyi` to the staging `Build (staging)` step's `env:`, and `PUBLIC_SITE_URL: https://app.luminavault.fyi` to the production `Build (production)` step's `env:`.

In `README.md`, add a row to the "Required for Phase 1" table:

```
| `PUBLIC_SITE_URL`     | Public (client) | Canonical origin of this deployment, **no trailing slash**. Drives `<link rel="canonical">`, `og:image` and `/sitemap.xml`. Empty falls back to `https://app.luminavault.fyi`. |
```

- [ ] **Step 9: Verify**

Run: `npm run check && npm run test:unit -- --run && npm run build`
Expected: 0 errors, tests pass, build succeeds.

Run: `ls .svelte-kit/cloudflare/sitemap.xml && grep -c '<loc>' .svelte-kit/cloudflare/sitemap.xml`
Expected: the file exists and the count is `PUBLIC_PATHS.length × locales.length` (15 with 5 paths and 3 locales).

- [ ] **Step 10: Commit**

```bash
git add src/lib/brand/site.ts src/lib/brand/site.test.ts src/routes/+layout.svelte \
        src/routes/sitemap.xml/+server.ts static/robots.txt .env.example README.md \
        .github/workflows/ci.yml .github/workflows/deploy.yml
git commit -m "feat(seo): canonical URL, absolute og:image and a sitemap

og:image is resolved against the page URL, so the relative path broke
every link preview. PUBLIC_SITE_URL carries the canonical origin per
environment so staging never advertises production."
```

---

## Task 4: Vault export

`GET /v1/vault/export` streams the whole vault as a ZIP and has existed since HER-91. Nothing in the web app calls it. "Own your brain" positioning needs a working export, and `ApiClient` has no binary path today.

**Files:**

- Modify: `src/lib/api/client.ts:85-99` (add `requestBlob` beside `requestText`)
- Create: `src/lib/vault/export.ts`, `src/lib/vault/export.test.ts`
- Modify: `src/routes/(app)/vault/+page.svelte`

**Interfaces:**

- Consumes: `session.api` (`ApiClient`) from `src/lib/stores/session.svelte.ts`.
- Produces: `ApiClient.requestBlob(path, options): Promise<Blob>`; `vaultExportFilename(now: Date): string` and `downloadVaultExport(api: ApiClient, now?: Date): Promise<void>` from `src/lib/vault/export.ts`. Task 6 calls `downloadVaultExport`.

- [ ] **Step 1: Write the failing test**

Create `src/lib/vault/export.test.ts`:

```ts
/**
 * Vault export. The endpoint streams a ZIP, so this is the one call in the
 * app that is not JSON — the interesting parts are the filename (a user ends
 * up with several of these in a Downloads folder) and the object-URL
 * lifecycle (a leaked blob URL pins the whole archive in memory).
 */

import { describe, expect, it, vi } from 'vitest';
import { downloadVaultExport, vaultExportFilename } from './export';

describe('vaultExportFilename', () => {
	it('is dated so repeated exports do not collide', () => {
		expect(vaultExportFilename(new Date('2026-09-11T14:30:00Z'))).toBe(
			'luminavault-export-2026-09-11.zip'
		);
	});

	it('zero-pads month and day', () => {
		expect(vaultExportFilename(new Date('2026-01-05T00:00:00Z'))).toBe(
			'luminavault-export-2026-01-05.zip'
		);
	});
});

describe('downloadVaultExport', () => {
	it('requests the export endpoint and revokes the object URL', async () => {
		const blob = new Blob(['PK'], { type: 'application/zip' });
		const api = { requestBlob: vi.fn().mockResolvedValue(blob) };

		const createObjectURL = vi.fn().mockReturnValue('blob:lv/1');
		const revokeObjectURL = vi.fn();
		vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });

		const click = vi.fn();
		const anchor = { href: '', download: '', rel: '', click, remove: vi.fn() };
		vi.spyOn(document, 'createElement').mockReturnValue(anchor as unknown as HTMLAnchorElement);
		vi.spyOn(document.body, 'appendChild').mockImplementation((node) => node);

		await downloadVaultExport(api as never, new Date('2026-09-11T00:00:00Z'));

		expect(api.requestBlob).toHaveBeenCalledWith('/v1/vault/export');
		expect(anchor.download).toBe('luminavault-export-2026-09-11.zip');
		expect(click).toHaveBeenCalledOnce();
		// A blob URL that is never revoked pins the entire archive in memory.
		expect(revokeObjectURL).toHaveBeenCalledWith('blob:lv/1');
	});
});
```

This one needs a DOM. Add the docblock as the very first line of the file:

```ts
// @vitest-environment jsdom
```

and add `jsdom` to devDependencies now (Task 11 also needs it):

```bash
bun add -d jsdom
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:unit -- --run src/lib/vault/export.test.ts`
Expected: FAIL — `Failed to resolve import "./export"`.

- [ ] **Step 3: Add `requestBlob` to the client**

In `src/lib/api/client.ts`, insert immediately after `requestText` (after line 99):

```ts
	/**
	 * For endpoints that answer with bytes rather than JSON — today only
	 * `GET /v1/vault/export`, which streams a ZIP. Shares `send`, so it gets
	 * the same bearer header, 401→refresh retry and error mapping.
	 */
	async requestBlob(path: string, options: RequestOptions = {}): Promise<Blob> {
		try {
			return await this.requestBlobOnce(path, options);
		} catch (error) {
			if (
				isAPIError(error) &&
				error.kind === 'unauthorized' &&
				this.shouldRetryAfterRefresh(options)
			) {
				await this.performRefreshOrSignOut();
				return await this.requestBlobOnce(path, options);
			}
			throw error;
		}
	}
```

and beside `requestTextOnce` (after line 157):

```ts
	private async requestBlobOnce(path: string, options: RequestOptions): Promise<Blob> {
		const response = await this.send(path, options);
		return response.blob();
	}
```

- [ ] **Step 4: Write the export module**

Create `src/lib/vault/export.ts`:

```ts
import type { ApiClient } from '$lib/api/client';

/** `luminavault-export-YYYY-MM-DD.zip` — dated, because people run this more than once. */
export function vaultExportFilename(now: Date = new Date()): string {
	const pad = (value: number) => String(value).padStart(2, '0');
	const stamp = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
	return `luminavault-export-${stamp}.zip`;
}

/**
 * Pulls the whole vault and hands it to the browser as a download.
 *
 * The archive can be large, so the object URL is revoked as soon as the click
 * has been dispatched — holding it keeps the entire blob resident.
 */
export async function downloadVaultExport(api: ApiClient, now: Date = new Date()): Promise<void> {
	const blob = await api.requestBlob('/v1/vault/export');
	const url = URL.createObjectURL(blob);
	try {
		const anchor = document.createElement('a');
		anchor.href = url;
		anchor.download = vaultExportFilename(now);
		anchor.rel = 'noopener';
		document.body.appendChild(anchor);
		anchor.click();
		anchor.remove();
	} finally {
		URL.revokeObjectURL(url);
	}
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm run test:unit -- --run src/lib/vault/export.test.ts`
Expected: PASS, 3 tests.

- [ ] **Step 6: Add the button to the vault page**

Read `src/routes/(app)/vault/+page.svelte` and find the header block that contains the search `Input` at line 146. Add to the script section:

```ts
import { downloadVaultExport } from '$lib/vault/export';
import { toast } from 'svelte-sonner';

let exporting = $state(false);

async function exportVault() {
	exporting = true;
	try {
		await downloadVaultExport(session.api);
		toast.success('Export started.');
	} catch (error) {
		toast.error(session.formatError(error));
	} finally {
		exporting = false;
	}
}
```

(`session` is already imported on that page; confirm the import name before adding, and reuse the existing `toast` import if one is present.)

Place the control next to the search field:

```svelte
<Button variant="outline" onclick={exportVault} disabled={exporting}>
	{exporting ? 'Preparing…' : 'Export vault'}
</Button>
```

- [ ] **Step 7: Verify**

Run: `npm run check && npm run lint && npm run test:unit -- --run`
Expected: 0 errors, all tests pass.

- [ ] **Step 8: Commit**

```bash
git add src/lib/api/client.ts src/lib/vault/export.ts src/lib/vault/export.test.ts \
        'src/routes/(app)/vault/+page.svelte' package.json bun.lock
git commit -m "feat(vault): export the vault from the web

GET /v1/vault/export has shipped since HER-91 with no caller on the web.
ApiClient gains requestBlob — the first non-JSON response in the app —
and the object URL is revoked immediately so a large archive is not
pinned in memory."
```

---

## Task 5: Billing page

`GET /v1/auth/me/billing` returns tier, trial state and whether enforcement is even on. The web app shows none of it, so a web user cannot tell what they are paying for. Purchase stays on iOS (RevenueCat + App Store); this page is read-only and says so.

**Files:**

- Create: `src/lib/settings/billing.svelte.ts`, `src/lib/settings/billing.test.ts`, `src/routes/(app)/settings/billing/+page.svelte`
- Modify: `src/lib/settings/sections.ts:106-120`

**Interfaces:**

- Consumes: `session.api`, `session.formatError` from `src/lib/stores/session.svelte.ts`.
- Produces: `createBillingViewModel()` returning `{ isLoading, error, billing, tierLabel, statusLine, load() }`; the pure helpers `tierLabel(tier)` and `statusLine(billing)`. Task 6's page links to `/settings/billing`.

- [ ] **Step 1: Write the failing test**

Create `src/lib/settings/billing.test.ts`:

```ts
/**
 * Billing copy. `MeBillingResponse.enforcementEnabled` is the field that makes
 * this honest: the server shipped an entitlement checker with the flag off, so
 * a page that rendered "Free — upgrade to unlock" while every capability was
 * in fact unlocked would be a lie the user could catch.
 */

import { describe, expect, it } from 'vitest';
import { statusLine, tierLabel } from './billing.svelte';
import type { MeBilling } from './billing.svelte';

const base: MeBilling = {
	tier: 'free',
	tierOverride: '',
	inTrial: false,
	daysRemaining: 0,
	enforcementEnabled: true
};

describe('tierLabel', () => {
	it('names every tier the contract allows', () => {
		expect(tierLabel('free')).toBe('Free');
		expect(tierLabel('trial')).toBe('Trial');
		expect(tierLabel('pro')).toBe('Pro');
		expect(tierLabel('ultimate')).toBe('Ultimate');
		expect(tierLabel('lapsed')).toBe('Lapsed');
		expect(tierLabel('archived')).toBe('Archived');
	});
});

describe('statusLine', () => {
	it('counts down a trial', () => {
		expect(statusLine({ ...base, tier: 'trial', inTrial: true, daysRemaining: 9 })).toBe(
			'9 days left in your trial.'
		);
	});

	it('uses the singular on the last day', () => {
		expect(statusLine({ ...base, tier: 'trial', inTrial: true, daysRemaining: 1 })).toBe(
			'1 day left in your trial.'
		);
	});

	it('says so plainly when a trial has run out', () => {
		expect(statusLine({ ...base, tier: 'trial', inTrial: true, daysRemaining: 0 })).toBe(
			'Your trial has ended.'
		);
	});

	it('does not claim a limit while enforcement is off', () => {
		expect(statusLine({ ...base, tier: 'free', enforcementEnabled: false })).toBe(
			'Everything is unlocked during the beta.'
		);
	});

	it('tells a lapsed user what happened', () => {
		expect(statusLine({ ...base, tier: 'lapsed' })).toBe(
			'Your subscription lapsed. Renew on iOS to restore it.'
		);
	});

	it('is quiet on a healthy paid tier', () => {
		expect(statusLine({ ...base, tier: 'pro' })).toBe('Your subscription is active.');
	});
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:unit -- --run src/lib/settings/billing.test.ts`
Expected: FAIL — `Failed to resolve import "./billing.svelte"`.

- [ ] **Step 3: Write minimal implementation**

Create `src/lib/settings/billing.svelte.ts`:

```ts
import { session } from '$lib/stores/session.svelte';
import type { components } from '$lib/types/generated/api';

export type MeBilling = components['schemas']['MeBillingResponse'];
export type BillingTier = MeBilling['tier'];

const TIER_LABELS: Record<BillingTier, string> = {
	free: 'Free',
	trial: 'Trial',
	pro: 'Pro',
	ultimate: 'Ultimate',
	lapsed: 'Lapsed',
	archived: 'Archived'
};

export function tierLabel(tier: BillingTier): string {
	return TIER_LABELS[tier];
}

/**
 * One sentence under the tier name.
 *
 * `enforcementEnabled` comes first on purpose: the server ships the
 * entitlement checker with the flag off, and telling someone they are limited
 * while nothing is actually gated is a claim they can disprove in one click.
 */
export function statusLine(billing: MeBilling): string {
	if (!billing.enforcementEnabled) return 'Everything is unlocked during the beta.';

	if (billing.inTrial) {
		if (billing.daysRemaining <= 0) return 'Your trial has ended.';
		const unit = billing.daysRemaining === 1 ? 'day' : 'days';
		return `${billing.daysRemaining} ${unit} left in your trial.`;
	}

	switch (billing.tier) {
		case 'lapsed':
			return 'Your subscription lapsed. Renew on iOS to restore it.';
		case 'archived':
			return 'This account is archived.';
		case 'free':
			return 'You are on the free tier.';
		default:
			return 'Your subscription is active.';
	}
}

export function createBillingViewModel() {
	let isLoading = $state(true);
	let error = $state<string | null>(null);
	let billing = $state<MeBilling | null>(null);

	return {
		get isLoading() {
			return isLoading;
		},
		get error() {
			return error;
		},
		get billing() {
			return billing;
		},
		get tierLabel() {
			return billing ? tierLabel(billing.tier) : '';
		},
		get statusLine() {
			return billing ? statusLine(billing) : '';
		},
		async load() {
			isLoading = true;
			error = null;
			try {
				billing = await session.api.request<MeBilling>('/v1/auth/me/billing');
			} catch (cause) {
				error = session.formatError(cause);
			} finally {
				isLoading = false;
			}
		}
	};
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:unit -- --run src/lib/settings/billing.test.ts`
Expected: PASS, 7 tests.

- [ ] **Step 5: Write the page**

Create `src/routes/(app)/settings/billing/+page.svelte`:

```svelte
<script lang="ts">
	import { onMount } from 'svelte';
	import SettingsSection from '$lib/components/settings/SettingsSection.svelte';
	import { createBillingViewModel } from '$lib/settings/billing.svelte';

	const vm = createBillingViewModel();

	onMount(() => {
		void vm.load();
	});
</script>

<div class="flex flex-col gap-6 pb-8">
	<header class="flex flex-col gap-3">
		<div>
			<p class="text-muted-foreground mt-1 text-sm">
				What your account is on, and where to change it.
			</p>
		</div>
	</header>

	{#if vm.isLoading}
		<p class="text-muted-foreground text-sm">Loading…</p>
	{:else if vm.error}
		<p class="text-destructive text-sm" role="alert">{vm.error}</p>
	{:else if vm.billing}
		<SettingsSection title="Your plan">
			<div class="flex flex-col gap-2">
				<p class="text-primary text-2xl font-semibold">{vm.tierLabel}</p>
				<p class="text-muted-foreground text-sm">{vm.statusLine}</p>
				{#if vm.billing.tierExpiresAt}
					<p class="text-muted-foreground text-xs">
						Renews or expires on {new Date(vm.billing.tierExpiresAt).toLocaleDateString()}.
					</p>
				{/if}
			</div>
		</SettingsSection>

		<SettingsSection
			title="Changing your plan"
			description="Subscriptions are bought and managed through the App Store in the iOS app. There is no way to buy or cancel from the web, and nothing here charges you."
		>
			<p class="text-muted-foreground text-sm">
				Open LuminaVault on iPhone or iPad, then Settings → Subscription. Cancellation and refunds
				are handled by Apple.
			</p>
		</SettingsSection>
	{/if}
</div>
```

- [ ] **Step 6: Register it in the settings index**

In `src/lib/settings/sections.ts`, add a new group after the `Data` group (before `Tools`):

```ts
	{
		group: 'Account',
		items: [
			{
				href: '/settings/billing',
				title: 'Plan',
				description: 'What your account is on, and where to change it.'
			},
			{
				href: '/settings/account',
				title: 'Account',
				description: 'Your sign-in details, a full export, and deleting everything.'
			}
		]
	},
```

`/settings/account` does not exist until Task 6. Do Task 6 before running `npm run check`, or the `Pathname` type rejects the href.

- [ ] **Step 7: Commit (after Task 6 lands — the sections entry references both routes)**

Hold this commit and make it together with Task 6.

---

## Task 6: Account page with deletion

Apple requires in-app account deletion for any app with account creation, and the web is now an account-creation surface. `DELETE /v1/account` exists (HER-92, GDPR erasure) and takes an optional password for re-auth.

**Files:**

- Create: `src/lib/settings/account.svelte.ts`, `src/lib/settings/account.test.ts`, `src/routes/(app)/settings/account/+page.svelte`
- Modify: `src/lib/settings/sections.ts` (already edited in Task 5)

**Interfaces:**

- Consumes: `session` from `src/lib/stores/session.svelte.ts`; `downloadVaultExport` from `src/lib/vault/export.ts` (Task 4).
- Produces: `createAccountViewModel()` returning `{ confirmation, password, canDelete, isDeleting, error, deleteAccount() }`, and `DELETE_CONFIRMATION_PHRASE`.

- [ ] **Step 1: Write the failing test**

Create `src/lib/settings/account.test.ts`:

```ts
/**
 * Account deletion is irreversible and wipes the vault. The only thing
 * standing between a misclick and that is the typed confirmation, so the
 * guard is tested rather than trusted to the markup's `disabled` attribute.
 */

import { describe, expect, it } from 'vitest';
import { DELETE_CONFIRMATION_PHRASE, confirmationMatches } from './account.svelte';

describe('confirmationMatches', () => {
	it('accepts the exact phrase', () => {
		expect(confirmationMatches(DELETE_CONFIRMATION_PHRASE)).toBe(true);
	});

	it('tolerates surrounding whitespace from a paste', () => {
		expect(confirmationMatches(`  ${DELETE_CONFIRMATION_PHRASE}  `)).toBe(true);
	});

	it('is case-insensitive', () => {
		expect(confirmationMatches(DELETE_CONFIRMATION_PHRASE.toLowerCase())).toBe(true);
	});

	it('rejects an empty box', () => {
		expect(confirmationMatches('')).toBe(false);
		expect(confirmationMatches('   ')).toBe(false);
	});

	it('rejects anything else, including a near miss', () => {
		expect(confirmationMatches('DELETE')).toBe(false);
		expect(confirmationMatches(`${DELETE_CONFIRMATION_PHRASE}!`)).toBe(false);
	});
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:unit -- --run src/lib/settings/account.test.ts`
Expected: FAIL — `Failed to resolve import "./account.svelte"`.

- [ ] **Step 3: Write minimal implementation**

Create `src/lib/settings/account.svelte.ts`:

```ts
import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import { session } from '$lib/stores/session.svelte';

/**
 * The phrase a user has to type before the delete button arms. Deliberately
 * not "DELETE" — this wipes the vault, not a row, and the word should be one
 * you cannot produce by mashing a key you already had under your finger.
 */
export const DELETE_CONFIRMATION_PHRASE = 'DELETE MY ACCOUNT';

export function confirmationMatches(value: string): boolean {
	return value.trim().toUpperCase() === DELETE_CONFIRMATION_PHRASE;
}

export function createAccountViewModel() {
	let confirmation = $state('');
	let password = $state('');
	let isDeleting = $state(false);
	let error = $state<string | null>(null);

	return {
		get confirmation() {
			return confirmation;
		},
		set confirmation(value: string) {
			confirmation = value;
		},
		get password() {
			return password;
		},
		set password(value: string) {
			password = value;
		},
		get isDeleting() {
			return isDeleting;
		},
		get error() {
			return error;
		},
		get canDelete() {
			return confirmationMatches(confirmation) && !isDeleting;
		},
		async deleteAccount(): Promise<void> {
			if (!confirmationMatches(confirmation)) return;
			isDeleting = true;
			error = null;
			try {
				// `password` is optional in the contract — OAuth-only accounts have
				// none — so an empty box sends no field rather than an empty string.
				await session.api.request<void>('/v1/account', {
					method: 'DELETE',
					body: password ? { password } : {}
				});
				// The account is gone; the tokens are worthless. Clear locally
				// rather than calling /logout against a user that no longer exists.
				session.clearLocalSession();
				await goto(resolve('/'));
			} catch (cause) {
				error = session.formatError(cause);
			} finally {
				isDeleting = false;
			}
		}
	};
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test:unit -- --run src/lib/settings/account.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 5: Write the page**

Create `src/routes/(app)/settings/account/+page.svelte`:

```svelte
<script lang="ts">
	import { resolve } from '$app/paths';
	import SettingsSection from '$lib/components/settings/SettingsSection.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { createAccountViewModel, DELETE_CONFIRMATION_PHRASE } from '$lib/settings/account.svelte';
	import { session } from '$lib/stores/session.svelte';
	import { downloadVaultExport } from '$lib/vault/export';
	import { toast } from 'svelte-sonner';

	const vm = createAccountViewModel();

	let exporting = $state(false);

	async function exportVault() {
		exporting = true;
		try {
			await downloadVaultExport(session.api);
			toast.success('Export started.');
		} catch (error) {
			toast.error(session.formatError(error));
		} finally {
			exporting = false;
		}
	}
</script>

<div class="flex flex-col gap-6 pb-8">
	<header class="flex flex-col gap-3">
		<div>
			<p class="text-muted-foreground mt-1 text-sm">
				Your sign-in details, a full export, and deleting everything.
			</p>
		</div>
	</header>

	<SettingsSection title="Signed in as">
		<dl class="flex flex-col gap-2 text-sm">
			<div class="flex justify-between gap-4">
				<dt class="text-muted-foreground">Email</dt>
				<dd>{session.email ?? '—'}</dd>
			</div>
			<div class="flex justify-between gap-4">
				<dt class="text-muted-foreground">Username</dt>
				<dd>{session.username ?? '—'}</dd>
			</div>
		</dl>
		<a class="text-primary text-sm underline" href={resolve('/settings/billing')}>
			See your plan
		</a>
	</SettingsSection>

	<SettingsSection
		title="Export everything"
		description="A ZIP of your whole vault — notes, wiki pages, sessions. Yours to keep, readable without this app."
	>
		<Button variant="outline" onclick={exportVault} disabled={exporting}>
			{exporting ? 'Preparing…' : 'Download my vault'}
		</Button>
	</SettingsSection>

	<SettingsSection
		title="Delete this account"
		description="Permanent. Your vault, memories, conversations and settings are erased, and this cannot be undone. Export first if you want a copy."
	>
		<div class="flex flex-col gap-3">
			<label class="flex flex-col gap-1 text-sm">
				<span class="text-muted-foreground"
					>Type <strong>{DELETE_CONFIRMATION_PHRASE}</strong> to confirm</span
				>
				<Input bind:value={vm.confirmation} autocomplete="off" aria-label="Deletion confirmation" />
			</label>
			<label class="flex flex-col gap-1 text-sm">
				<span class="text-muted-foreground"
					>Password (leave blank if you sign in with Apple or Google)</span
				>
				<Input
					type="password"
					bind:value={vm.password}
					autocomplete="current-password"
					aria-label="Password"
				/>
			</label>
			{#if vm.error}
				<p class="text-destructive text-sm" role="alert">{vm.error}</p>
			{/if}
			<Button
				variant="destructive"
				disabled={!vm.canDelete}
				onclick={() => vm.deleteAccount()}
				class="self-start"
			>
				{vm.isDeleting ? 'Deleting…' : 'Delete my account'}
			</Button>
		</div>
	</SettingsSection>
</div>
```

- [ ] **Step 6: Write the e2e spec**

Create `e2e/account.e2e.ts`:

```ts
/**
 * The account surfaces a stranger needs and Apple requires: what plan they
 * are on, a full export, and a way to delete everything.
 */

import { gotoApp, expect, test } from './fixtures/app';

test.describe('billing', () => {
	test('shows the tier and says purchases happen on iOS', async ({ page }) => {
		await gotoApp(page, '/settings/billing');
		await expect(page.getByText('Your plan')).toBeVisible();
		await expect(page.getByText('Changing your plan')).toBeVisible();
	});
});

test.describe('account deletion', () => {
	test('the delete button stays disabled until the phrase matches', async ({ page }) => {
		await gotoApp(page, '/settings/account');
		const button = page.getByRole('button', { name: 'Delete my account' });
		await expect(button).toBeDisabled();

		await page.getByLabel('Deletion confirmation').fill('delete');
		await expect(button).toBeDisabled();

		await page.getByLabel('Deletion confirmation').fill('DELETE MY ACCOUNT');
		await expect(button).toBeEnabled();
	});
});
```

Add the two endpoints to `e2e/fixtures/api-mock.ts`'s `ROUTES` table so the strict mock does not 501 them. Match the style of the existing entries:

```ts
	'GET /v1/auth/me/billing': json(p.billingResponse),
	'DELETE /v1/account': withStatus(204),
```

and add to `e2e/fixtures/payloads.ts`:

```ts
/** `GET /v1/auth/me/billing` — a trial account with enforcement on. */
export const billingResponse = {
	tier: 'trial',
	tierOverride: '',
	inTrial: true,
	daysRemaining: 9,
	enforcementEnabled: true
};
```

Import `withStatus` in `api-mock.ts` if the `ROUTES` table does not already reference it — it is defined in that same file, so no import is needed.

- [ ] **Step 7: Verify**

Run: `npm run check && npm run lint && npm run test:unit -- --run`
Expected: 0 errors, all tests pass. `sections.ts` now type-checks because both routes exist.

Run: `npm run test:e2e`
Expected: PASS.

- [ ] **Step 8: Commit (Tasks 5 and 6 together)**

```bash
git add src/lib/settings/billing.svelte.ts src/lib/settings/billing.test.ts \
        src/lib/settings/account.svelte.ts src/lib/settings/account.test.ts \
        src/lib/settings/sections.ts \
        'src/routes/(app)/settings/billing/+page.svelte' \
        'src/routes/(app)/settings/account/+page.svelte' \
        e2e/account.e2e.ts e2e/fixtures/api-mock.ts e2e/fixtures/payloads.ts
git commit -m "feat(settings): plan and account pages

A web user could not see what tier they were on, export their vault, or
delete their account — the last of which Apple requires now that the web
creates accounts. Billing copy leads on enforcementEnabled so the page
never claims a limit the server is not applying."
```

---

## Task 7: chart.js loads on demand

`/home` statically bundles chart.js (73 KB gz inside `nodes/20`) through `MixDonutCard` and `ActivityChartCard`, so it is parsed before the first card paints.

**Files:**

- Modify: `src/lib/components/dashboard/DashboardChart.svelte:1-32,56-82`

**Interfaces:**

- Consumes: nothing.
- Produces: unchanged public props (`type`, `data`, `options`, `ariaLabel`) — `MixDonutCard` and `ActivityChartCard` need no edits.

- [ ] **Step 1: Replace the static import with a lazy one**

In `src/lib/components/dashboard/DashboardChart.svelte`, replace lines 1-32 with:

```svelte
<script lang="ts">
	import { onMount } from 'svelte';
	import type { Chart as ChartClass, ChartConfiguration, ChartType } from 'chart.js';

	// chart.js was a static import, which put all 73 KB gz of it inside the
	// `/home` route node — parsed before the first card could paint. The type
	// imports above are erased at build time; only this dynamic import pulls
	// code, and only once the component is actually mounted.
	let ChartCtor: typeof ChartClass | null = null;

	async function loadChart(): Promise<typeof ChartClass> {
		if (ChartCtor) return ChartCtor;
		const {
			ArcElement,
			BarController,
			BarElement,
			CategoryScale,
			Chart,
			DoughnutController,
			Legend,
			LinearScale,
			LineController,
			LineElement,
			PointElement,
			Tooltip
		} = await import('chart.js');

		Chart.register(
			BarController,
			BarElement,
			LineController,
			LineElement,
			PointElement,
			ArcElement,
			DoughnutController,
			CategoryScale,
			LinearScale,
			Tooltip,
			Legend
		);

		ChartCtor = Chart;
		return Chart;
	}
```

- [ ] **Step 2: Make `render` async and guard the effect**

Replace lines 56-82 (the `render` function, `onMount` and `$effect`) with:

```svelte
	// The chart inputs are passed in rather than closed over, so the `$effect`
	// below subscribes to them by reading them at the call site. Reading them
	// here instead would make the effect's dependencies invisible.
	async function render(
		chartType: ChartType,
		chartData: ChartConfiguration['data'],
		chartOptions: ChartConfiguration['options']
	) {
		const Chart = await loadChart();
		// The module can resolve after the component is torn down.
		if (!canvas) return;
		chart?.destroy();
		chart = new Chart(canvas, {
			type: chartType,
			data: chartData,
			options: {
				responsive: true,
				maintainAspectRatio: false,
				animation: reducedMotion() ? false : undefined,
				...chartOptions
			}
		});
	}

	onMount(() => {
		void render(type, data, options);
		return () => chart?.destroy();
	});

	$effect(() => {
		// Re-render only once the first render has produced a chart; the mount
		// path owns the initial one, and racing it would build two.
		if (chart) void render(type, data, options);
	});
```

and change the `chart` declaration on line 47 to use the type import:

```ts
let chart: ChartClass | undefined;
```

- [ ] **Step 2b: Run the checks**

Run: `npm run check`
Expected: 0 errors.

- [ ] **Step 3: Verify chart.js left the route node**

Run: `npm run build`
Then:

```bash
grep -rl "chart.js\|Chart.register" .svelte-kit/output/client/nodes/ | head
```

Expected: no output — chart.js is now in its own chunk, not in any route node.

```bash
ls -l .svelte-kit/output/client/nodes/20.*.js | awk '{print $5}'
```

Expected: materially smaller than the 214 KB raw recorded in the audit.

- [ ] **Step 4: Commit**

```bash
git add src/lib/components/dashboard/DashboardChart.svelte
git commit -m "perf(home): load chart.js only when a chart mounts

It was a static import, so 73 KB gz sat inside the /home route node and
was parsed before the first card painted. Type-only imports stay static
because they are erased at build time."
```

---

## Task 8: three.js loads only when the graph is worth drawing

`CommandCenterHero` mounts `MiniForceGraph`, which dynamically imports `three` + `3d-force-graph` — 403 KB gz — for a 200px decorative preview, on every `/home` visit. The only opt-out today is `prefers-reduced-motion`.

**Files:**

- Modify: `src/lib/components/brain/MiniForceGraph.svelte:68-80`

**Interfaces:**

- Consumes: nothing.
- Produces: unchanged props. `BrainCoreSphere` remains the fallback, as it already is for reduced-motion.

- [ ] **Step 1: Add the gates**

In `src/lib/components/brain/MiniForceGraph.svelte`, replace lines 68-80 (from `onMount(() => {` down to and including the opening `(async () => {`) with:

```ts
	/**
	 * Whether this device wants a 403 KB gz WebGL scene for a 200px decoration.
	 *
	 * Reduced motion was the only gate, so every visit to /home paid for
	 * three.js + 3d-force-graph before the page was interactive (audit W-06).
	 * A coarse pointer is the tell for a phone, where the preview is smallest
	 * and the download most expensive, and Save-Data is an explicit ask.
	 */
	function wantsHeavyScene(): boolean {
		if (typeof window.matchMedia !== 'function') return false;
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
		if (window.matchMedia('(pointer: coarse)').matches) return false;
		const connection = (navigator as { connection?: { saveData?: boolean } }).connection;
		if (connection?.saveData) return false;
		return true;
	}

	onMount(() => {
		if (!browser) return;
		if (!wantsHeavyScene() || nodes.length === 0 || !container) {
			fallback = true;
			return;
		}

		let graph: { _destructor?: () => void } | null = null;
		let disposed = false;

		// Even on a device that wants it, nothing loads until the graph is on
		// screen: the hero can sit below the fold on a short viewport, and a
		// user who never scrolls to it should never pay for it.
		const target = container;
		const observer = new IntersectionObserver(
			(entries) => {
				if (!entries.some((entry) => entry.isIntersecting)) return;
				observer.disconnect();
				void start();
			},
			{ rootMargin: '200px' }
		);
		observer.observe(target);

		const start = async () => {
```

- [ ] **Step 2: Close the new function and the observer**

Replace lines 138-144 (the `})();` that closed the old IIFE, through the end of `onMount`'s return) with:

```ts
		};

		return () => {
			disposed = true;
			observer.disconnect();
			graph?._destructor?.();
		};
	});
```

The body between `const start = async () => {` and `};` is the previous IIFE body, unchanged.

- [ ] **Step 3: Run the checks**

Run: `npm run check && npm run lint`
Expected: 0 errors.

- [ ] **Step 4: Verify by hand in the browser**

```bash
npm run dev
```

Open `http://localhost:5173/home` in Chrome with DevTools → Network, filtered to JS, throttled to "Fast 4G":

1. Desktop viewport, hero visible: `three` and `3d-force-graph` chunks load **after** the rest of the page, and the graph renders.
2. DevTools → Rendering → "Emulate CSS media feature prefers-reduced-motion: reduce", reload: neither chunk loads; `BrainCoreSphere` renders instead.
3. Toggle device toolbar to iPhone (coarse pointer), reload: neither chunk loads.

- [ ] **Step 5: Commit**

```bash
git add src/lib/components/brain/MiniForceGraph.svelte
git commit -m "perf(home): load the 3D preview only when it is wanted and visible

three.js + 3d-force-graph is 403 KB gz for a 200px decoration, and
reduced-motion was the only thing that could opt out. Now it also skips
coarse pointers and Save-Data, and waits for the element to scroll into
view. /brain is untouched — there the graph is the page."
```

---

## Task 9: DOMPurify replaces sanitize-html

`dompurify` is in `package.json` and imported nowhere; `sanitize-html` ships instead and drags `htmlparser2` + `postcss` into a 74 KB gz chunk loaded by chat, brain, today and vault. Two comments already claim DOMPurify is the sanitizer.

**Files:**

- Modify: `src/lib/chat/markdown.ts:1-2,32-62`, `src/lib/chat/markdown.test.ts`, `src/lib/components/chat/MarkdownContent.svelte:15`, `src/hooks.server.ts:14-18,39-43`, `package.json`

**Interfaces:**

- Consumes: nothing.
- Produces: `renderChatMarkdown(source, options)` keeps its exact signature and behaviour. No caller changes.

- [ ] **Step 1: Write the failing test**

Add to `src/lib/chat/markdown.test.ts`, and put `// @vitest-environment jsdom` as the file's first line (DOMPurify needs a DOM; `jsdom` was added as a devDependency in Task 4):

```ts
describe('sanitization', () => {
	it('strips script tags', () => {
		const html = renderChatMarkdown('<script>alert(1)</script>hello');
		expect(html).not.toContain('<script');
		expect(html).toContain('hello');
	});

	it('strips inline event handlers', () => {
		const html = renderChatMarkdown('<img src="x" onerror="alert(1)">');
		expect(html).not.toContain('onerror');
	});

	it('strips javascript: URLs', () => {
		const html = renderChatMarkdown('[click](javascript:alert(1))');
		expect(html).not.toContain('javascript:');
	});

	it('keeps the markdown constructs chat actually uses', () => {
		const html = renderChatMarkdown(
			'# Title\n\n- a\n- b\n\n`code` and **bold**\n\n| h |\n| - |\n| c |'
		);
		expect(html).toContain('<h1');
		expect(html).toContain('<li');
		expect(html).toContain('<code');
		expect(html).toContain('<strong');
		expect(html).toContain('<table');
	});

	it('keeps a normal link and its href', () => {
		const html = renderChatMarkdown('[docs](https://example.com/a)');
		expect(html).toContain('href="https://example.com/a"');
	});

	/**
	 * DOMPurify degrades to a passthrough when there is no DOM — its
	 * `sanitize` returns the input unchanged and `isSupported` is false. In a
	 * Worker SSR context that would turn the sanitizer into a no-op and ship
	 * raw model output into the page, so the module must refuse rather than
	 * silently pass.
	 */
	it('refuses to render when no DOM is available', async () => {
		const { assertSanitizerSupported } = await import('./markdown');
		expect(() => assertSanitizerSupported(false)).toThrow(/sanitizer/i);
		expect(() => assertSanitizerSupported(true)).not.toThrow();
	});
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test:unit -- --run src/lib/chat/markdown.test.ts`
Expected: FAIL — `assertSanitizerSupported` is not exported.

- [ ] **Step 3: Write minimal implementation**

In `src/lib/chat/markdown.ts`, replace lines 1-2:

```ts
import DOMPurify from 'dompurify';
import { marked } from 'marked';
```

and replace the `sanitizeHtml(...)` call at lines 32-62 with:

```ts
const parsed = marked.parse(source, { async: false }) as string;
assertSanitizerSupported(DOMPurify.isSupported);
const sanitized = DOMPurify.sanitize(parsed, {
	ALLOWED_TAGS: [
		'a',
		'b',
		'blockquote',
		'br',
		'code',
		'del',
		'em',
		'hr',
		'h1',
		'h2',
		'h3',
		'h4',
		'h5',
		'h6',
		'i',
		'li',
		'ol',
		'p',
		'pre',
		'strong',
		'table',
		'tbody',
		'td',
		'th',
		'thead',
		'tr',
		'ul'
	],
	ALLOWED_ATTR: ['href', 'title', 'class', 'align'],
	ALLOWED_URI_REGEXP: /^(?:https?|mailto|tel):/i,
	// `marked` produces a plain fragment; keeping the whole document would
	// let a crafted input smuggle <html>/<body> wrappers into the bubble.
	WHOLE_DOCUMENT: false,
	RETURN_DOM: false,
	RETURN_DOM_FRAGMENT: false
});
```

and add near the top of the file, after the cache declarations:

```ts
/**
 * DOMPurify is a passthrough when there is no DOM: `sanitize` returns its
 * input and `isSupported` is false. That is a silent XSS hole in any
 * server-side render, so the module refuses instead of degrading.
 */
export function assertSanitizerSupported(isSupported: boolean): void {
	if (!isSupported) {
		throw new Error(
			'renderChatMarkdown: no DOM available, so the sanitizer cannot run. ' +
				'This must only be called in the browser.'
		);
	}
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm run test:unit -- --run src/lib/chat/markdown.test.ts`
Expected: PASS — the pre-existing cache tests plus the six new ones.

- [ ] **Step 5: Drop the dead dependency and fix the two lying comments**

```bash
bun remove sanitize-html @types/sanitize-html
```

In `src/lib/components/chat/MarkdownContent.svelte:15`, change `sanitize-html` to `DOMPurify` in the comment.

In `src/hooks.server.ts`, the comments at `:17` and `:41` already say "DOMPurify" and are now correct — leave them.

- [ ] **Step 6: Verify the chunk shrank**

Run: `npm run build`

```bash
grep -rl "htmlparser2\|postcss" .svelte-kit/output/client/ | head
```

Expected: no output.

- [ ] **Step 7: Run everything**

Run: `npm run check && npm run lint && npm run test:unit -- --run && npm run test:e2e`
Expected: all pass.

- [ ] **Step 8: Commit**

```bash
git add src/lib/chat/markdown.ts src/lib/chat/markdown.test.ts \
        src/lib/components/chat/MarkdownContent.svelte package.json bun.lock
git commit -m "perf(chat): sanitize with DOMPurify and drop sanitize-html

dompurify was a dependency nobody imported while sanitize-html shipped,
pulling htmlparser2 + postcss into a 74 KB gz chunk on chat, brain,
today and vault. DOMPurify silently passes input through when there is
no DOM, so the module now refuses rather than degrading to a no-op."
```

---

## Task 10: CI runs the e2e suite, and there is one package manager

`ci.yml` runs `check`, `build` and `test:unit`. The e2e specs — including the stranger path and everything added above — have never run in CI. Two lockfiles disagree about the dependency tree, and the scaffold tests are still counted.

**Files:**

- Modify: `playwright.config.ts:13-22`, `.github/workflows/ci.yml`, `package.json:19-22`, `.gitignore`, `README.md`
- Delete: `package-lock.json`, `src/lib/vitest-examples/`

**Interfaces:**

- Consumes: nothing.
- Produces: the env var `PW_NO_BUILD`, honoured by `playwright.config.ts`.

- [ ] **Step 1: Let Playwright reuse a build the caller already made**

In `playwright.config.ts`, replace lines 13-22 with:

```ts
	// A cold `vite build` for this app takes ~280s on a developer laptop, and
	// `wrangler dev` still has to boot the worker afterwards. The 60s default
	// meant `bun run test:e2e` could never pass from a clean tree.
	//
	// `PW_NO_BUILD=1` skips the build for a caller that has already made one —
	// CI builds once for the deploy artifact and would otherwise pay for a
	// second identical build here.
	webServer: {
		command: process.env.PW_NO_BUILD ? 'npm run preview' : 'npm run build && npm run preview',
		port: PORT,
		timeout: 600_000,
		// Locally, reuse whatever is already serving 4173 so iterating on a spec
		// does not pay for a rebuild each time. CI always starts its own.
		reuseExistingServer: !process.env.CI,
		stdout: 'pipe',
		stderr: 'pipe'
	},
```

- [ ] **Step 2: Add the e2e step to CI**

In `.github/workflows/ci.yml`, after the existing `bun run test:unit` step, add:

```yaml
# The e2e suite has never run in CI, so the stranger path, the settings
# redirects and the bundle-hygiene assertions could all break on main
# without anything going red. Chromium is already installed above for
# the browser-mode unit tests; PW_NO_BUILD reuses the Build step's
# output instead of paying for a second ~280s build.
- name: E2E
  run: bun run test:e2e
  env:
    PUBLIC_API_BASE_URL: https://api-staging.luminavault.fyi
    PUBLIC_SITE_URL: https://app-staging.luminavault.fyi
    PW_NO_BUILD: '1'

- name: Upload Playwright report
  if: failure()
  uses: actions/upload-artifact@v4
  with:
    name: playwright-report
    path: playwright-report/
    retention-days: 7
```

`npm run test:e2e` runs `playwright install chromium` first, which is a no-op once the earlier step has installed it.

- [ ] **Step 3: One package manager**

```bash
git rm package-lock.json
git rm -r src/lib/vitest-examples
```

Append to `.gitignore`:

```
# bun is the package manager — CI and Cloudflare both install from bun.lock.
package-lock.json
```

In `package.json`, change the three `npm run` references in scripts to `bun run`:

```json
		"test": "bun run test:unit -- --run && bun run test:e2e",
		"predev": "bun run copy-assets",
		"prebuild": "bun run copy-assets",
```

Leave `playwright.config.ts`'s `npm run build && npm run preview` — Playwright spawns it through a shell where `npm` resolves fine, and changing it would couple the config to bun being on PATH.

In `README.md`, replace the install line under "Local development":

```bash
bun install                      # CI and Cloudflare install from bun.lock
```

and change the command table's `npm run` prefixes to `bun run`.

- [ ] **Step 4: Verify**

Run: `npm run check && npm run lint && npm run test:unit -- --run`
Expected: 0 errors; the suite count drops by the two scaffold specs.

Run: `npm run build && PW_NO_BUILD=1 npm run test:e2e`
Expected: the suite starts in seconds rather than rebuilding, and passes.

- [ ] **Step 5: Commit**

```bash
git add playwright.config.ts .github/workflows/ci.yml package.json .gitignore README.md
git commit -m "ci: run the e2e suite, and settle on bun

The e2e specs had never run in CI, so the stranger path could break on
main with everything still green. PW_NO_BUILD reuses the Build step's
output rather than paying for a second 280s build. Drops the duplicate
package-lock.json and the vitest scaffold examples."
```

---

## Task 11: Bundle-size budget

Nothing stops the next static import from putting 200 KB back on the landing page. `bundle-hygiene.e2e.ts` already establishes the pattern of asserting against build output; this adds size ceilings, set from the numbers after Tasks 7–9.

**Files:**

- Create: `e2e/bundle-budget.e2e.ts`

**Interfaces:**

- Consumes: the built client at `.svelte-kit/output/client`, same as `bundle-hygiene.e2e.ts`.
- Produces: nothing.

- [ ] **Step 1: Measure the current, post-optimization sizes**

```bash
npm run build
node -e "
const { readdirSync, readFileSync, statSync } = require('node:fs');
const { gzipSync } = require('node:zlib');
const { join } = require('node:path');
const walk = (d) => readdirSync(d).flatMap((e) => {
  const f = join(d, e);
  return statSync(f).isDirectory() ? walk(f) : [f];
});
const gz = (f) => gzipSync(readFileSync(f)).length;
const nodes = walk('.svelte-kit/output/client/nodes').filter((f) => f.endsWith('.js'));
for (const f of nodes.sort()) console.log((gz(f)/1024).toFixed(1).padStart(8), 'KB gz', f);
const total = walk('.svelte-kit/output/client/_app/immutable').filter((f) => f.endsWith('.js')).reduce((n, f) => n + gz(f), 0);
console.log('total immutable JS:', (total/1024/1024).toFixed(2), 'MB gz');
"
```

Note the numbers for `nodes/2.*.js` (landing) and `nodes/20.*.js` (`/home`). Set each ceiling in Step 2 to roughly **1.25×** the measured value — tight enough to catch a regression, loose enough that a legitimate feature does not trip it on the first commit.

- [ ] **Step 2: Write the budget test**

Create `e2e/bundle-budget.e2e.ts`. Replace `LANDING_BUDGET_KB` and `HOME_BUDGET_KB` with the numbers from Step 1.

```ts
/**
 * Size ceilings on the two route nodes that matter.
 *
 * `/home` carried a static chart.js import and an ungated three.js load, and
 * the landing page pulled the session store and API client only to redirect
 * (audit W-06, W-07, W-17). Each was a one-line static import that nothing
 * would have caught. These budgets are that missing check.
 *
 * When one fails: find what was added, and either make it dynamic or raise
 * the number deliberately in the same commit with a note saying why. Raising
 * it silently defeats the point.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const NODES = join(ROOT, '.svelte-kit/output/client/nodes');
const IMMUTABLE = join(ROOT, '.svelte-kit/output/client/_app/immutable');

/** Landing — the first paint a stranger gets. */
const LANDING_BUDGET_KB = 40;
/** `/home` — the first authenticated page. */
const HOME_BUDGET_KB = 60;
/** Everything the client could ever download. A ratchet, not a per-page rule. */
const TOTAL_BUDGET_MB = 2.2;

function walk(dir: string): string[] {
	return readdirSync(dir).flatMap((entry) => {
		const full = join(dir, entry);
		return statSync(full).isDirectory() ? walk(full) : [full];
	});
}

function gzippedKb(file: string): number {
	return gzipSync(readFileSync(file)).length / 1024;
}

/** SvelteKit names route nodes `<id>.<hash>.js`; the id is stable across builds. */
function routeNode(id: number): string {
	const matches = readdirSync(NODES).filter((f) => f.startsWith(`${id}.`) && f.endsWith('.js'));
	expect(
		matches,
		`expected exactly one node file for route ${id}, got ${matches.join(', ')}`
	).toHaveLength(1);
	return join(NODES, matches[0]);
}

test.describe('bundle budget', () => {
	test('the landing route node stays small', () => {
		const size = gzippedKb(routeNode(2));
		expect(
			size,
			`landing node is ${size.toFixed(1)} KB gz, over the ${LANDING_BUDGET_KB} KB budget`
		).toBeLessThan(LANDING_BUDGET_KB);
	});

	test('the /home route node stays small', () => {
		const size = gzippedKb(routeNode(20));
		expect(
			size,
			`/home node is ${size.toFixed(1)} KB gz, over the ${HOME_BUDGET_KB} KB budget`
		).toBeLessThan(HOME_BUDGET_KB);
	});

	test('total client JavaScript stays under the ratchet', () => {
		const files = walk(IMMUTABLE).filter((f) => f.endsWith('.js'));
		// Guard against a vacuous pass on a broken or missing build.
		expect(
			files.length,
			'no JavaScript in the build — the output looks wrong, not small'
		).toBeGreaterThan(20);
		const totalMb = files.reduce((sum, f) => sum + gzippedKb(f), 0) / 1024;
		expect(
			totalMb,
			`total client JS is ${totalMb.toFixed(2)} MB gz, over the ${TOTAL_BUDGET_MB} MB ratchet`
		).toBeLessThan(TOTAL_BUDGET_MB);
	});
});
```

- [ ] **Step 3: Confirm the route-node ids are right**

Route node ids come from the build manifest, and they shift when routes are added — Tasks 5 and 6 added two. Verify before trusting the test. This prints each route alongside the leaf node id that serves it:

```bash
node --input-type=module -e '
import { readFileSync } from "node:fs";
const src = readFileSync(".svelte-kit/output/server/manifest-full.js", "utf8");
const re = /id:\s*"([^"]*)"[\s\S]{0,600}?leaf:\s*(\d+)/g;
const rows = [...src.matchAll(re)].map((m) => [Number(m[2]), m[1] || "/"]);
for (const [id, route] of rows.sort((a, b) => a[0] - b[0])) {
  console.log(String(id).padStart(3), route);
}
'
```

Find the rows for `/` and `/(app)/home`. If they are not `2` and `20`, update the two `routeNode(...)` arguments to match.

- [ ] **Step 4: Run the budget test**

Run: `npm run build && PW_NO_BUILD=1 npx playwright test e2e/bundle-budget.e2e.ts`
Expected: PASS, 3 tests.

- [ ] **Step 5: Prove it can fail**

Temporarily add a static import of chart.js to `src/routes/(app)/home/+page.svelte`, rebuild, and confirm the `/home` budget test goes red. Then revert.

```bash
npm run build && PW_NO_BUILD=1 npx playwright test e2e/bundle-budget.e2e.ts
git checkout 'src/routes/(app)/home/+page.svelte'
```

Expected: FAIL with the "over the N KB budget" message, then a clean tree.

- [ ] **Step 6: Commit**

```bash
git add e2e/bundle-budget.e2e.ts
git commit -m "test(perf): budget the landing and /home route nodes

Every regression this plan fixed was a one-line static import that
nothing would have caught. Ceilings are set ~25% above the current
sizes; raising one is fine, raising one silently is not."
```

---

## Self-Review

**Spec coverage.** Audit findings addressed: W-04 (Task 1), W-06 (Task 8), W-07 (Task 9), W-09 + W-18 (Task 10), plus the e2e-never-runs-in-CI and no-bundle-budget gaps from "Test gaps" (Tasks 10, 11). Launch-plan P1 #8 billing (Task 5) and #9 deletion + export (Tasks 4, 6). PWA and sitemap/og come from this conversation's scope, not the audit (Tasks 2, 3).

**Deliberately out of scope, and why.** W-05 (`load()` migration) is an L-effort refactor touching 49 route components and belongs in its own plan — it would also invalidate the route-node ids Task 11 pins. W-08 (CSP nonce via `svelte.config.js`) requires restoring a config file the repo deleted and carries its own regression risk. W-12/W-15 are owner verdicts, not engineering. W-13/W-14/W-16/W-17 are P2s. `{{LEGAL_ENTITY}}` is owner-blocked. The Cloudflare token and the Namecheap→Cloudflare nameserver move are owner actions and are the actual reason nothing is live.

**Ordering note.** Task 11 must run last: it pins route-node ids, and Tasks 5–6 add routes while Tasks 7–9 change sizes. Task 5's `sections.ts` edit does not type-check until Task 6 creates `/settings/account`, which is why they share a commit.

**Known risk.** Task 9 changes a security boundary. DOMPurify's allowlist is not a literal translation of the `sanitize-html` config — `sanitize-html` defaults included tags this list drops. If a chat reply renders visibly worse after this lands, add the tag to `ALLOWED_TAGS` rather than widening the attribute list.
