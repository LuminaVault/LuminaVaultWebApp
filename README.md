# LuminaVault Web App

SvelteKit PWA — **Agentic OS companion** for LuminaVault. Same Hummingbird API as iOS: Command Center home, Think/chat (SSE), spaces, Brain graph, skills, settings. Static UI on Cloudflare; **all API traffic goes directly from the browser to `LuminaVaultServer`** (no API proxy through Workers).

Monorepo context: lives beside `LuminaVaultServer/`, `LuminaVaultClient/`, and `LuminaVaultShared/` under `ObsidianClaudeBrain/`. OpenAPI types are generated from `LuminaVaultServer/Sources/AppAPI/openapi.yaml`. The brain-graph types (`src/lib/types/generated/api-go.d.ts`) come from the Go server's spec instead, through `npm run gen:api:go`. Positioning: [../docs/AGENTIC_OS.md](../docs/AGENTIC_OS.md).

## Prerequisites

- Node.js 20+
- A running `LuminaVaultServer` instance (local Docker or remote VPS)
- Copy `.env.example` → `.env` and set at least `PUBLIC_API_BASE_URL`

## Local development

CI and Cloudflare install from `bun.lock`; local development uses `npm` (see
`package-lock.json`) — the two are not yet consolidated onto one package
manager.

```bash
npm install --legacy-peer-deps   # openapi-typescript peer dep vs TS 6
cp .env.example .env
npm run dev                      # http://localhost:5173 — also runs copy-assets predev
```

Useful commands:

| Command                      | Purpose                                                    |
| ---------------------------- | ---------------------------------------------------------- |
| `npm run check`              | Wrangler types + `svelte-check`                            |
| `npm run test:unit -- --run` | Vitest (SSE parser, format helpers, etc.)                  |
| `npm run test:e2e`           | Playwright e2e suite (also runs in CI)                     |
| `npm run gen:api`            | Regenerate `src/lib/types/generated/api.d.ts` from OpenAPI |
| `npm run build`              | Production build for Cloudflare Workers/Pages              |
| `npm run preview`            | Preview production worker locally                          |

## Environment variables

SvelteKit loads `.env` at dev/build time. **`PUBLIC_*` vars are baked into the client bundle** at build time; they are not secret.

### Required for Phase 1 (LuminaVault API client)

| Variable              | Scope           | Description                                                                                                                                                                                                         |
| --------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PUBLIC_API_BASE_URL` | Public (client) | Base URL of `LuminaVaultServer`, **no trailing slash**. Local: `http://127.0.0.1:8080`. Production: `https://api.luminavault.fyi` (or your VPS hostname). Used by `src/lib/api/client.ts` for all REST + SSE calls. |
| `PUBLIC_SITE_URL`     | Public (client) | Canonical origin of this deployment, **no trailing slash**. Drives `<link rel="canonical">`, `og:image` and `/sitemap.xml`. Empty falls back to `https://app.luminavault.fyi`.                                      |

### Product analytics (PostHog, optional)

| Variable              | Scope           | Description                                                                                                                                                                                               |
| --------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PUBLIC_POSTHOG_KEY`  | Public (client) | PostHog project API key (`phc_…`). **Empty = analytics off**: `posthog-js` is never loaded and no request leaves the page. Set it in the Cloudflare/CI build environment for production.                  |
| `PUBLIC_POSTHOG_HOST` | Public (client) | PostHog ingestion origin, default `https://eu.i.posthog.com`. Must be an origin (no path) — it is also added to the CSP `connect-src` by `src/hooks.server.ts`; mirror it in `_headers` if you change it. |

`src/lib/telemetry/posthog.ts` loads the SDK with a dynamic `import()` from our bundle (no third-party `<script>`), identifies by user id only, sends `$pageview` on every navigation and the funnel events `web_register_started`, `web_register_completed`, `web_login_completed`, `web_vault_created`, `web_first_capture`, `web_chat_first_answer`.

Example (`.env`):

```env
PUBLIC_API_BASE_URL=http://127.0.0.1:8080
```

### Runtime override (no rebuild)

Users can override the API URL in **Settings → Server Connection**. The value is stored in `localStorage` (`lv.apiBaseUrl`) and takes precedence over `PUBLIC_API_BASE_URL` after sign-in. Saving a new URL probes `GET /health`, signs the user out, and requires login against the new host.

### Scaffold / future (Better Auth + Drizzle)

These come from the SvelteKit template and are **not** used for LuminaVault login in Phase 1 (auth is JWT against `LuminaVaultServer`):

| Variable             | Scope       | Description                                                 |
| -------------------- | ----------- | ----------------------------------------------------------- |
| `DATABASE_URL`       | Server only | SQLite/LibSQL URL for template Drizzle DB (`file:local.db`) |
| `ORIGIN`             | Server only | Better Auth base URL (e.g. `http://localhost:5173`)         |
| `BETTER_AUTH_SECRET` | Server only | Better Auth signing secret (32+ chars if enabled)           |

Do not commit real secrets. Keep `.env` gitignored; commit only `.env.example`.

### Production build (Cloudflare)

Set `PUBLIC_API_BASE_URL` in the Cloudflare Pages/Workers build environment **before** `npm run build`, so the deployed bundle points at your production API. Wrangler config: `wrangler.jsonc` (static assets + worker entry).

## CORS (operators)

The browser calls the API cross-origin. **`LuminaVaultServer` must allow the web app origin** or requests fail in the browser (even if `curl` works).

### Server setting

On the VPS / Docker Compose stack, set:

```env
CORS_ALLOWEDORIGINS=https://app.luminavault.fyi,http://localhost:5173
```

- Env key: `CORS_ALLOWEDORIGINS` (comma-separated, **no spaces** inside URLs).
- Documented in `LuminaVaultServer/docs/CONFIG.md` and `LuminaVaultServer/docs/integration.md`.
- **Empty value** → server allows all origins (`*`) — dev only; never leave empty in production.
- **Non-empty** → only listed origins get `Access-Control-Allow-Origin`; credentials (`Authorization` bearer) are allowed.

### Origins to allow

| Environment | Web origin (UI)                                   | API (`PUBLIC_API_BASE_URL`)   |
| ----------- | ------------------------------------------------- | ----------------------------- |
| Local dev   | `http://localhost:5173`                           | `http://127.0.0.1:8080`       |
| Production  | `https://app.luminavault.fyi` (or your Pages URL) | `https://api.luminavault.fyi` |

Add **every** hostname users open in the browser (custom domain, `*.pages.dev`, preview URLs) to `CORS_ALLOWEDORIGINS`. The API origin does not need to be listed — only the **page** origin.

After changing CORS, restart the `app` container / redeploy the API.

### What the server allows today

From `LuminaVaultServer` CORS middleware:

- Methods: `GET`, `POST`, `PUT`, `DELETE`, `PATCH`, `OPTIONS`
- Headers: `Content-Type`, `Authorization`
- Credentials: enabled (needed for bearer JWT)

Chat and gateway apply streams use **POST or GET `text/event-stream` directly to the API** — not proxied through Cloudflare Workers in Phase 1.

### Verify CORS

1. Open the web app and sign in.
2. DevTools → Network: API calls should return `200` with `Access-Control-Allow-Origin` matching your page origin.
3. Preflight `OPTIONS` should succeed for `POST` with `Authorization` and `Content-Type: application/json`.
4. Quick check from a shell (replace origins):

```bash
curl -i -X OPTIONS "http://127.0.0.1:8080/v1/auth/me" \
  -H "Origin: http://localhost:5173" \
  -H "Access-Control-Request-Method: GET" \
  -H "Access-Control-Request-Headers: authorization,content-type"
```

Expect `204`/`200` and `Access-Control-Allow-Origin: http://localhost:5173` when that origin is allowlisted.

### MFA note (optional)

If you enable email MFA on login and the web client sends a `mfa-auth-v1: true` header, the server’s CORS `allowHeaders` list may need to include `mfa-auth-v1` (see `LuminaVaultWebApp/docs/PHASED-PLAN.md`). Phase 1 web MFA uses `/login/mfa` without that header unless you add it in a later pass.

## Architecture (Phase 1)

```
Browser (SvelteKit UI)
  ├─ REST  ──HTTPS + Bearer JWT──► LuminaVaultServer
  └─ SSE   ──POST/GET stream──────► LuminaVaultServer

Cloudflare Pages/Workers ── serves static JS/CSS/HTML only
```

JWT: access token in memory; refresh token in `sessionStorage`. Guards in `src/routes/(app)/+layout.svelte`.

## Related docs

- Phase plan: `docs/PHASED-PLAN.md`
- Deployment index: `../LUMINAVAULT_DEPLOYMENT_CONFIG_GUIDE.md`
- Server config & CORS detail: `../LuminaVaultServer/docs/CONFIG.md`, `../LuminaVaultServer/docs/integration.md`
- Asset copy (tab icons, brand): `docs/ASSETS.md`
