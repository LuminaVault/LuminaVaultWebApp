# LuminaVault Web — Phased Implementation Plan

SvelteKit companion for the existing Hummingbird API. **No new backend logic** unless noted as a deployment prerequisite. Build page-by-page, mirroring iOS flows and reusing iOS brand assets.

---

## Phase 0: Documentation Discovery (read before any code)

### Sources consulted

| Source                        | Path                                                                              | Use for                                                                             |
| ----------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| OpenAPI contract              | `LuminaVaultServer/Sources/AppAPI/openapi.yaml`                                   | Endpoint paths, request/response schemas                                            |
| Shared DTOs                   | `LuminaVaultShared/Sources/LuminaVaultShared/APIDTOs.swift`                       | Auth MFA fields, `QueryStreamEvent`, gateway SSE types (when OpenAPI is incomplete) |
| iOS HTTP layer                | `LuminaVaultClient/LuminaVaultClient/API/Core/BaseHTTPClient.swift`               | 401 refresh, 402 paywall                                                            |
| iOS SSE parser                | `LuminaVaultClient/LuminaVaultClient/API/Core/StreamingEndpoint.swift`            | **Byte-level** SSE framing (do not use line iterators that drop blank lines)        |
| iOS feature parity            | `Features/Home/`, `Features/Spaces/`, `Features/Chat/`, `Features/Settings/`      | UX and API call sequences                                                           |
| Pairing auth (not in OpenAPI) | `LuminaVaultServer/Sources/App/Auth/Pairing/PairingController.swift`              | QR web sign-in                                                                      |
| CORS / deploy                 | `LuminaVaultServer/docs/integration.md`, `LUMINAVAULT_DEPLOYMENT_CONFIG_GUIDE.md` | `CORS_ALLOWEDORIGINS`                                                               |
| Bruno collection              | `LuminaVaultCollection/LuminaVaultServer/`                                        | Example requests (generated from OpenAPI)                                           |
| Web scaffold                  | `LuminaVaultWebApp/`                                                              | Svelte 5 runes, Tailwind 4, Cloudflare adapter                                      |
| iOS assets                    | `LuminaVaultClient/LuminaVaultClient/Assets.xcassets/Lumina/`                     | Tab icons, mascot, premium icons                                                    |
| Design tokens                 | `LuminaVaultClient/LuminaVaultClient/Utilities/LVPalette.swift`                   | cyanGold dark palette                                                               |

### Allowed APIs (Phase 1)

**Auth**

- `POST /v1/auth/login` — `{ email, password }` → `AuthResponse`
- `POST /v1/auth/refresh` — `{ refreshToken }` → rotated pair
- `POST /v1/auth/logout` — `{ refreshToken }` + Bearer
- `POST /v1/auth/mfa/verify` — `{ challengeId, code }`
- `GET /v1/auth/me` — profile
- `POST /v1/vault/create` — when `vaultInitialized: false`
- Pairing (hand-typed): `POST /v1/auth/pairing/start`, `GET /v1/auth/pairing/{pairingId}`, QR payload `luminavault://pair?id=&code=`

**Dashboard**

- `GET /v1/dashboard/stats`, `/profile`, `/home`
- `GET /v1/tasks?limit=5`, `GET /v1/insights?limit=3`
- `GET /v1/analytics/usage-summary`

**Spaces**

- `GET/POST /v1/spaces`, `GET/PUT/DELETE /v1/spaces/{id}`

**Chat**

- `POST /v1/conversations`, `GET /v1/conversations`, `GET/DELETE /v1/conversations/{id}`
- `POST /v1/conversations/{id}/messages/stream` — SSE `QueryStreamEvent`

**Settings**

- `GET/PUT /v1/me/preferences/llm` — managed vs BYOK
- `GET/PUT/DELETE /v1/me/providers/{provider}`, `POST .../test`, `GET .../models`
- `GET/PUT/DELETE /v1/settings/hermes`, `POST /v1/settings/hermes/test`
- `GET /v1/me/hermes-gateways`, `GET/PUT/DELETE /v1/me/hermes-gateways/{id}`, `POST .../test`
- `POST /v1/me/hermes-gateways/apply`, `GET .../apply/{jobID}/stream` (SSE)
- WhatsApp: `POST .../whatsapp/pair`, `GET .../whatsapp/pair/{sessionID}/stream` (SSE)

### Anti-patterns (do NOT)

- Do **not** use `EventSource` for chat — stream is **POST** with JSON body.
- Do **not** parse SSE with `ReadableStream` line helpers that discard empty lines — port `SSEFrameParser` from iOS.
- Do **not** proxy SSE through Cloudflare Workers in Phase 1 — browser calls API **directly** (CORS allowlisted).
- Do **not** invent endpoints or DTO fields; extend OpenAPI + shared Swift if contract is wrong.
- Do **not** send `HermesConfigPutRequest` as snake_case — server expects **camelCase** for Hermes config.
- Do **not** assume pairing or MFA resend match OpenAPI — verify `PairingController.swift` and `APIDTOs.swift`.

### Deployment prerequisites (not new API logic)

1. Add web origin to VPS `CORS_ALLOWEDORIGINS` (e.g. `https://app.luminavault.com` or `http://localhost:5173` for dev).
2. Optional: add `mfa-auth-v1` to CORS `allowHeaders` if email MFA on login is enabled (`AuthController` + `App+build.swift`).

### Architecture decision

```mermaid
flowchart LR
  subgraph browser [Browser PWA]
    SK[SvelteKit UI]
    API[lib/api client]
    SSE[lib/api/sse]
  end
  subgraph cf [Cloudflare Pages]
    Static[Static assets only]
  end
  subgraph vps [LuminaVaultServer]
    HB[Hummingbird API]
  end
  SK --> API
  SK --> SSE
  API -->|HTTPS Bearer JWT| HB
  SSE -->|POST text/event-stream| HB
  Static --> SK
```

- **JWT in browser:** access token in memory; refresh token in `sessionStorage` (same tradeoff as SPA; optional httpOnly BFF later).
- **Auth guard:** client-side in `(app)/+layout.svelte` (no server session on Cloudflare for Phase 1).
- **Env:** `PUBLIC_API_BASE_URL` (e.g. `https://api.luminavault.com` or `http://127.0.0.1:8080`).

---

## Phase 1A: Foundation (project structure + API layer)

### What to implement

1. **Remove demo routes** (`src/routes/demo/`, default welcome page).
2. **Install shadcn-svelte** (Button, Input, Card, Dialog, Sheet, Tabs, Badge, ScrollArea, Sonner/toast).
3. **Theme** — copy palette from `LVPalette.swift` (`cyanGold` dark) into `src/lib/theme/palette.css` + Tailwind `@theme` tokens:
   - Primary `#00D4FF`, accent `#F59E0B`, background `#070D1E`
4. **Assets** — symlink or copy (prefer copy at build time script) from:
   - `LuminaVaultClient/.../Assets.xcassets/Lumina/Tab/*.imageset` → `static/icons/tab/`
   - `Lumina/Mascot/*.imageset` → `static/brand/`
   - Document source paths in `docs/ASSETS.md`
5. **Types** — add script:
   ```bash
   openapi-typescript ../LuminaVaultServer/Sources/AppAPI/openapi.yaml -o src/lib/types/generated/api.d.ts
   ```
   Hand-add `src/lib/types/pairing.ts` from `PairingController.swift` structs.
6. **API client** — copy patterns from iOS, not invent:
   - `src/lib/api/client.ts` — `fetch` wrapper, JSON snake_case decode, Bearer injection, 401 → single-flight refresh, 402 handler stub
   - `src/lib/api/sse.ts` — port `SSEFrameParser` (`feed(bytes)`, blank-line flush, `[DONE]`, 120s timeout)
   - `src/lib/api/errors.ts` — mirror `APIError` cases
7. **Session store** — `src/lib/stores/session.svelte.ts` (`$state`): tokens, user, `vaultInitialized`, `signIn`, `signOut`, `refreshIfNeeded`
8. **App shell layout** — `(app)/+layout.svelte`: sidebar nav (desktop), collapsible on tablet, icons from iOS tab assets

### Doc references

- iOS client: `BaseHTTPClient.swift`, `TokenRefreshCoordinator.swift`
- OpenAPI: `components/schemas/AuthResponse`, `QueryStreamEvent`

### Verification

- [ ] `npm run check` passes
- [ ] Unit test: `sse.test.ts` feeds bytes from iOS test vectors (blank line between events)
- [ ] `grep -r "EventSource" src/lib/api` → empty for chat path
- [ ] Theme matches cyan/gold on `/` placeholder shell

---

## Phase 1B: Authentication pages

### Routes

| Route           | Purpose                                |
| --------------- | -------------------------------------- |
| `/login`        | Email + password                       |
| `/login/mfa`    | OTP when `mfaRequired`                 |
| `/login/pair`   | QR code + poll (optional tab on login) |
| `/register`     | Optional Phase 1 stretch               |
| `/vault/create` | Gate when `vaultInitialized === false` |

### What to implement

1. **Email login** — `POST /v1/auth/login`; handle empty tokens + `mfaRequired` → navigate to MFA.
2. **MFA verify** — `POST /v1/auth/mfa/verify`.
3. **QR pairing** — copy flow from `PairingController.swift`:
   - Start → render QR (`luminavault://pair?id=&code=`)
   - Poll `GET /v1/auth/pairing/{id}` every 2s until `approved` or TTL
4. **Session persistence** — restore on load; debounced `GET /v1/auth/me` (5 min, like iOS)
5. **Vault bootstrap** — redirect to `/vault/create` → `POST /v1/vault/create`
6. **Logout** — `POST /v1/auth/logout` + clear storage

### iOS parity reference

- `AuthViewModel.swift`, `AppState.handleAuthSuccess`, `WebSignInApprovalView.swift` (app side only)

### Verification

- [ ] Login → lands on `/home` with valid JWT
- [ ] Refresh on 401 from a protected `GET /v1/dashboard/home`
- [ ] QR flow works with iOS Settings → Approve Web Sign-In
- [ ] Unauthenticated visit to `/home` redirects to `/login`

---

## Phase 1C: Dashboard / Home (`/home`)

### What to implement

Copy iOS `HomeViewModel.refresh()` parallel fetch pattern:

| Card        | Endpoint                          | UI                                 |
| ----------- | --------------------------------- | ---------------------------------- |
| Brain stats | `GET /v1/dashboard/stats`         | memories today/total, last compile |
| Profile HUD | `GET /v1/dashboard/profile`       | power level, badges, counts        |
| Summary     | `GET /v1/dashboard/home`          | skills/jobs/reminders grid         |
| Tasks       | `GET /v1/tasks?limit=5`           | list with empty state              |
| Insights    | `GET /v1/insights?limit=3`        | cards + dismiss later              |
| Usage       | `GET /v1/analytics/usage-summary` | MTD tokens/cost                    |
| Health      | lightweight ping or stats         | online indicator                   |

- Per-card loading/error (`CardState<T>` pattern from iOS)
- Hero: mascot `hermie-hero` + aurora background (CSS radial gradients from `View+LVBackground`)
- Quick actions: navigate to `/spaces`, `/chat`, `/settings`

### Verification

- [ ] Pull-to-refresh or manual refresh reloads all cards independently
- [ ] One failed endpoint does not blank entire page
- [ ] Desktop: 2–3 column grid; tablet: 2 columns

---

## Phase 1D: Spaces (`/spaces`)

### Routes

| Route               | Purpose                                                |
| ------------------- | ------------------------------------------------------ |
| `/spaces`           | Grid list, search, category filter                     |
| `/spaces/new`       | Create sheet/page                                      |
| `/spaces/[id]/edit` | Edit                                                   |
| `/spaces/[id]`      | Detail stub (note count; full vault browser = Phase 2) |

### What to implement

1. List — `GET /v1/spaces`, client-side search + category filter (`__all__` slug like iOS)
2. Create — `POST /v1/spaces` (`CreateSpaceRequest`)
3. Edit — `PUT /v1/spaces/{id}`
4. Delete — confirm dialog with iOS copy (notes → `_deleted_…`); optimistic UI + rollback
5. `SpaceCard` — color, icon, note count, last compiled

### iOS parity reference

- `SpacesListView.swift`, `SpacesViewModel.swift`, `SpaceEditorSheet.swift`

### Verification

- [ ] CRUD round-trip against local or staging API
- [ ] Delete rollback on simulated 500

---

## Phase 1E: Think / Chat (`/chat`)

### Routes

| Route                    | Purpose          |
| ------------------------ | ---------------- |
| `/chat`                  | New conversation |
| `/chat/[conversationId]` | Thread view      |

### What to implement

1. **Conversation list** — sidebar or drawer: `GET /v1/conversations`
2. **New chat** — `POST /v1/conversations` on first send
3. **Stream send** — `POST /v1/conversations/{id}/messages/stream` with `{ content }`
4. **SSE handler** — decode `QueryStreamEvent`:
   - `source` → citation chips (`QueryHitDTO`)
   - `token` → append assistant text (optional typewriter)
   - `fallback` → provider banner
   - `follow_ups` → suggestion chips
   - `done` / `error` → finalize or show error (assistant not saved on error)
5. **Composer** — multiline, send disabled while streaming, abort via `AbortController`
6. **Markdown** — assistant bubbles with GFM (later: wikilinks like iOS)
7. **Config bump** — when LLM settings saved, start new conversation (mirror `llmConfigVersion`)

Default transport: **memory-grounded** conversation stream only in Phase 1 (`fresh` `/v1/llm/chat` optional stretch).

### Verification

- [ ] Tokens appear incrementally (no full-buffer wait)
- [ ] Stream survives 60s+ cold start (120s timeout)
- [ ] 401 on stream connect triggers refresh + retry once
- [ ] Vitest: parser handles multi-byte UTF-8 split across chunks

---

## Phase 1F: Settings (`/settings/*`)

### Route map (page by page)

| Route                         | iOS equivalent                       | API                                            |
| ----------------------------- | ------------------------------------ | ---------------------------------------------- |
| `/settings`                   | `SettingsRootView`                   | hub links                                      |
| `/settings/intelligence`      | `LLMPreferencesPaneView`             | `/v1/me/preferences/llm`, `/v1/me/providers/*` |
| `/settings/hermes`            | `HermesGatewayPaneView` (server URL) | `/v1/settings/hermes`                          |
| `/settings/gateways`          | `HermesGatewaysPaneView`             | `/v1/me/hermes-gateways`                       |
| `/settings/gateways/[id]`     | `HermesGatewayDetailView`            | PUT/DELETE/test per gateway                    |
| `/settings/gateways/apply`    | apply job UI                         | POST apply + SSE progress                      |
| `/settings/gateways/whatsapp` | `WhatsAppPairingView`                | pair + SSE QR stream                           |
| `/settings/server`            | `ServerConnectionView`               | `PUBLIC_API_BASE_URL` override (localStorage)  |

### Intelligence page

- Toggle managed vs BYOK (`LLMBrainMode`)
- Managed save: pin OpenRouter + default model (copy from `LLMPreferencesPaneViewModel`)
- BYOK: provider picker, inline API key → `PUT /v1/me/providers/{id}`, model list, fallback chain
- Test connection buttons

### Hermes server page

- GET/PUT/DELETE `/v1/settings/hermes`
- Auth header modes (none / bearer / basic) → single `authHeader` string
- Test POST `/v1/settings/hermes/test`
- Show verified badge from `verifiedAt`

### Messaging gateways page

- List catalog entries with status badges (copy `HermesGatewaysPaneView` summary section)
- Per-gateway detail forms from OpenAPI schemas
- **Apply flow:** POST apply → subscribe to `GET .../apply/{jobID}/stream` (GET SSE — can use fetch stream with same parser)
- **WhatsApp:** POST pair → SSE QR events on pair stream page
- Footer copy from iOS: config stored encrypted; Hermes runs gateways on host

### Verification

- [ ] Managed ↔ BYOK switch persists after reload
- [ ] Hermes test shows success/failure toast
- [ ] Gateway list loads; edit saves via PUT
- [ ] Apply stream shows step progress (or graceful 404 `apply_unavailable`)

---

## Phase 2+ (backlog — after Phase 1 solid)

| Phase                | Pages                                   | Key APIs                                                           |
| -------------------- | --------------------------------------- | ------------------------------------------------------------------ |
| 2 — Vault browser    | `/spaces/[id]/files`, reader            | Vault file APIs, markdown render, wikilinks                        |
| 3 — Kanban           | `/boards`, `/boards/[id]`               | Kanban OpenAPI tag, drag-and-drop (`@dnd-kit`)                     |
| 4 — Jobs             | `/jobs`, `/jobs/[id]`                   | `/v1/jobs`, skills runs                                            |
| 5 — Memory / Brain   | `/brain`, `/memory`                     | `/v1/memory/*`, graph if exposed                                   |
| 6 — Capture          | `/capture`, import wizards              | upload, zip, bookmarks endpoints                                   |
| 7 — PWA polish       | manifest, service worker, offline shell | Workbox or `@vite-pwa/sveltekit`                                   |
| 8 — OAuth / Passkeys | social login on web                     | `/v1/auth/oauth/*`, webauthn (needs `WEBAUTHN_RELYINGPARTYORIGIN`) |

---

## Final verification (end of Phase 1)

1. **Contract audit** — Bruno or manual calls match every implemented client method.
2. **Anti-pattern grep**
   - No `EventSource` for POST streams
   - No duplicate DTO interfaces diverging from OpenAPI
   - No secrets in repo
3. **Commands**
   ```bash
   cd LuminaVaultWebApp && npm run check && npm run lint && npm run test
   ```
4. **Manual UAT checklist**
   - [ ] Login → home → spaces CRUD → chat stream → change LLM mode → configure gateway → logout
   - [ ] Desktop 1280px+ layout usable; tablet 768px sidebar collapses
   - [ ] Dark theme cyan/gold consistent with iOS screenshots
5. **Docs** — update `LuminaVaultWebApp/README.md` with env vars and CORS note for operators.

---

## Suggested directory layout (target end of Phase 1)

```
LuminaVaultWebApp/src/
  lib/
    api/
      client.ts
      sse.ts
      auth.ts
      dashboard.ts
      spaces.ts
      conversations.ts
      settings/
        llm-preferences.ts
        hermes-config.ts
        hermes-gateways.ts
    components/
      ui/           # shadcn-svelte
      layout/       # AppShell, Sidebar, PageHeader
      home/
      spaces/
      chat/
      settings/
    stores/
      session.svelte.ts
      api-config.svelte.ts
    theme/
      palette.css
    types/
      generated/api.d.ts
      pairing.ts
      stream-events.ts
  routes/
    (auth)/
      login/
      vault/create/
    (app)/
      +layout.svelte
      home/
      spaces/
      chat/
      settings/
        intelligence/
        hermes/
        gateways/
  static/
    brand/
    icons/
```

---

## Execution order (one chat session per phase)

| Session | Phase  | Deliverable                                |
| ------- | ------ | ------------------------------------------ |
| 1       | 1A     | Shell, theme, API client, SSE parser tests |
| 2       | 1B     | Auth + vault gate                          |
| 3       | 1C     | Home dashboard                             |
| 4       | 1D     | Spaces CRUD                                |
| 5       | 1E     | Chat streaming                             |
| 6       | 1F     | Settings (intelligence, Hermes, gateways)  |
| 7       | Verify | UAT + lint + doc update                    |

Each session should start by re-reading this file and the cited iOS/OpenAPI sources for that phase only.
