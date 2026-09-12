# Getting the web app live — the full sequence

Companion to [`DEPLOYING-THE-WEB-APP.md`](./DEPLOYING-THE-WEB-APP.md), which
covers the Cloudflare token and the DNS background. This is the ordered
sequence from where the repo stands today to a launched web app at feature
parity with iOS.

Verified against the code on 2026-09-12. Anything unverified is marked.

## The ordering constraint

**OAuth cannot be set up before hosting.** Every provider binds its credentials
to the final origin:

| Provider | What is bound to the origin          |
| -------- | ------------------------------------ |
| Google   | Authorized JavaScript origins        |
| Apple    | Services ID → domains + return URLs  |
| X        | Redirect URI                         |
| Passkeys | The relying-party ID _is_ the domain |

Register any of these against a `workers.dev` URL and every one has to be
redone after the domain moves. So the domain is decided first, hosting second,
OAuth third.

The same constraint is why **passkeys cannot work on `workers.dev` at all** if
the relying-party ID is `luminavault.fyi` — the browser refuses a credential
whose RP ID is not a suffix of the page's origin.

---

## Phase C — DNS

Only needed for `app.luminavault.fyi`. Skip it entirely if launching on
`workers.dev`, but note that skipping it also drops passkeys from scope.

A Workers Custom Domain only works for a zone Cloudflare hosts, and DNS has one
authoritative provider per zone — so this moves _all_ of `luminavault.fyi`.

**C1. Inventory what exists today.** These are the live records; Cloudflare's
importer usually finds them, but confirm every one by hand:

| Record                          | Value                                                | Note                                         |
| ------------------------------- | ---------------------------------------------------- | -------------------------------------------- |
| `luminavault.fyi` AAAA          | `2a01:4f8:c015:c938::`                               | apex is **IPv6-only** — there is no A record |
| `api.luminavault.fyi` A         | `178.105.244.185`                                    | **the iOS app depends on this**              |
| `api-staging.luminavault.fyi` A | `178.105.244.185`                                    | resolves, but nothing serves it (see D0)     |
| `luminavault.fyi` MX            | `eforward1..5.registrar-servers.com`                 | Namecheap Email Forwarding                   |
| `luminavault.fyi` TXT           | `v=spf1 include:spf.efwd.registrar-servers.com ~all` | SPF for the above                            |
| `luminavault.fyi` CAA           | `0 issue "letsencrypt.org"`                          | blocks other CAs — see C4                    |

**C2. Add the zone in Cloudflare** (Free plan is enough). Let it import, then
diff the imported set against the table above.

**C3. Replace email forwarding _before_ flipping.** Namecheap's free forwarding
only works while Namecheap runs the DNS. The moment nameservers change, mail to
`@luminavault.fyi` stops. Set up Cloudflare Email Routing and let it write its
own MX + SPF records, replacing the Namecheap ones.

**C4. Widen or remove the CAA record.** It currently permits only
`letsencrypt.org`. Cloudflare's Universal SSL does not always issue from Let's
Encrypt, so certificate provisioning can fail while that record stands.
_(Cloudflare's current CA list is unverified — check their SSL/TLS docs at the
time you do this.)_

**C5. Keep `api*` DNS-only (grey cloud).** Proxying the Swift backend through
Cloudflare changes TLS termination, timeouts and WebSocket behaviour. None of
that has been tested, and `api.luminavault.fyi` is serving live TestFlight
users.

**C6. Flip the nameservers at Namecheap** to the pair Cloudflare assigns. Then
re-check `api.luminavault.fyi/health` returns 200 before doing anything else.

**C7. Add the Workers Custom Domains** for `app.luminavault.fyi` and
`app-staging.luminavault.fyi` (the staging `PUBLIC_SITE_URL` already points at
the latter).

---

## Phase D — OAuth and passkeys

### D0. Decide what the staging API is

`https://api-staging.luminavault.fyi` currently returns **404 from Traefik even
with TLS bypassed**, which means no Ingress claims that host — the staging API
is not deployed. The self-signed "TRAEFIK DEFAULT CERT" is a symptom, not the
cause: cert-manager never requested a certificate because nothing asked for one.

Per `LuminaVaultServer/docs/deploy.md` this stack is k3s + ArgoCD syncing from
`LuminaVaultInfra@main`, so the fix lives there:

```sh
argocd app get api-staging
kubectl -n staging get ingress,certificate,pods
kubectl -n cert-manager logs deploy/cert-manager | grep api-staging
```

Either stand staging back up, or point the staging worker's
`PUBLIC_API_BASE_URL` at the production API. The second is one line in
`deploy.yml` and works today — at the cost of a public preview URL talking to
production data.

### D1. Server: accept more than one audience per provider

**This is a code change, and it blocks web OAuth.**
`Sources/App/Auth/OAuth/GoogleOAuthProvider.swift:43` verifies:

```swift
guard payload.aud.value.contains(audience) else { throw OAuthError.invalidToken }
```

`audience` is a single `String` from `oauth.google.clientId`, and
`AppleOAuthProvider` does the same with one Services ID. iOS already occupies
both slots, and a web client ID is necessarily different — for Apple especially,
native verifies against the App ID while web verifies against a Services ID.

So `audience: String` needs to become a set, with the providers in
`App+build.swift:497-502` constructed from a list. Until that lands, a web
Google or Apple token is rejected as `invalidToken`.

Note also that **X is a different flow**: `/v1/auth/oauth/x/exchange` takes
`OAuthAccessTokenRequest` — an access token — while Google and Apple take an
ID token.

### D2. Server: enable WebAuthn

Config keys (`App+build.swift:149-152`):

| Key                           | Value                         |
| ----------------------------- | ----------------------------- |
| `webauthn.enabled`            | `true`                        |
| `webauthn.relyingPartyId`     | `luminavault.fyi`             |
| `webauthn.relyingPartyName`   | `LuminaVault`                 |
| `webauthn.relyingPartyOrigin` | `https://app.luminavault.fyi` |

`WebAuthnService.swift:127` returns nil unless enabled **and** both ID and
origin are non-empty, so all three must be set together.

Gotcha: the two compose files disagree on the env spelling —
`WEBAUTHN_RELYINGPARTYID` in `docker-compose.yml` versus
`WEBAUTHN_RELYING_PARTY_ID` in `docker-compose.production.yml`. Confirm which
spelling the config reader expects before sealing it into the k3s `api-env`
secret.

Setting the RP ID to `luminavault.fyi` (not `app.luminavault.fyi`) lets one
credential work across subdomains, and matches what iOS associated-domains
would use.

### D3. Register the provider apps — after C is done

- **Google Cloud Console** → Credentials → OAuth client ID → _Web application_
  → Authorized JavaScript origins: `https://app.luminavault.fyi`. Take the
  client ID into `oauth.google.clientId`'s audience list.
- **Apple Developer** → Identifiers → **Services ID** (not the App ID) → enable
  Sign in with Apple → domain `luminavault.fyi`, return URL
  `https://app.luminavault.fyi/login`. The Services ID is the audience.
- **X developer portal** → OAuth 2.0 client → redirect URI
  `https://app.luminavault.fyi/login`.

### D4. Web UI — my side

In this order, cheapest and least blocked first:

1. **Passkeys.** `navigator.credentials`, no SDK, no CSP change. Endpoints
   exist: `/v1/auth/webauthn/{register,authenticate}/{begin,finish}` and
   `/v1/auth/webauthn/credentials`. The begin/finish payloads are opaque and
   must bypass the client's snake_case encoder — `bodyEncoding: 'json'` — or
   `clientDataJSON` becomes `client_data_j_s_o_n` and verification fails.
2. **Google**, then **Apple**, then **X**. Each needs a third-party SDK; verify
   the Worker's CSP allows them before committing to that approach.
3. **Phone OTP** if wanted: `/v1/auth/phone/{start,verify}` already exist.

Registration UI (managing your own passkeys) belongs in `/settings/account`,
mirroring the iOS Passkeys pane.

---

## Phase E — remaining parity

Confirmed still missing on 2026-09-12. None is blocked by DNS or the server.

| #   | Gap                                       | Endpoints that already exist                                             |
| --- | ----------------------------------------- | ------------------------------------------------------------------------ |
| 2.3 | Quick capture (global, 4 modes)           | `/v1/ingestions`, `/v1/import`, `/v1/import/files`, `/v1/capture/safari` |
| 2.4 | Voice mode                                | `/v1/transcribe`, `/v1/tts`                                              |
| 2.5 | Reflect (patterns/contradictions/beliefs) | `/v1/skills/{name}/run`, `/v1/skills/outputs`                            |
| 2.6 | Memos                                     | `/v1/memos`                                                              |
| 2.7 | Visual search                             | **blocked — needs a server endpoint, see below**                         |
| 2.8 | Memory editing                            | `/v1/memory/{id}`, `/review`, `/lineage`, `/provenance`                  |

### 2.7 needs a server endpoint before it can be built

iOS runs on-device Vision OCR over a screenshot and searches memories with the
extracted text. The browser has no equivalent, and the two endpoints that look
like they should cover it do not compose:

- `POST /v1/vision/embed` returns a float vector.
- `POST /v1/memory/search` accepts `query: string` and nothing else.

There is nowhere to send the vector, so `/v1/vision/embed` currently has no
caller that can use its output. Either of these unblocks the web:

**Option A — an image-to-text endpoint.** The web uploads the image, the server
OCRs it, and returns text the existing search can take.

```
POST /v1/vision/ocr
  body: { image: <base64>, mimeType: image/png | image/jpeg | image/webp }
  200:  { text: string }
```

**Option B — let memory search take an embedding.** Add an optional
`embedding: number[]` to `MemorySearchRequest`, mutually exclusive with
`query`. Smaller, and it gives `/v1/vision/embed` a purpose at last — but it
only works if image and text embeddings share a vector space, which is worth
confirming against the model before choosing it.

Browser OCR (`tesseract.js`) was considered and rejected: it works, but pulls
2-3 MB of wasm and language data that then needs self-hosting or a CSP
exception on the Worker — for one screen, when the server already does OCR
during ingestion.

2.2 (onboarding funnel) is built and waiting in PR #26.

**Permanently out of scope** — no web equivalent exists, and they should be
struck from "parity" rather than tracked as debt: widgets, Share Extension,
Siri/App Intents, HealthKit, Spotlight, background tasks, EventKit, Photos
indexing, biometric unlock, on-device Vision OCR, Apple on-device inference,
and the device-command WebSocket.

---

## How deploys actually work

Three pipelines, settled after an incident on 2026-09-12 in which a Cloudflare
build deployed production with staging's variables.

| Target                           | Deployed by                                                   | Trigger                                           |
| -------------------------------- | ------------------------------------------------------------- | ------------------------------------------------- |
| `luminavaultwebapp-staging`      | Cloudflare Workers Builds, bound to the staging Worker        | every push to `main`                              |
| `luminavaultwebapp` (production) | GitHub Actions `deploy.yml`                                   | `workflow_dispatch` with `deploy_production=true` |
| —                                | Cloudflare Workers Builds, bound to the **production** Worker | builds only; its deploy command is an `echo`      |

The third row is the important one. A Workers Build deploys **the Worker it is
bound to**, not the one named in `--config` — the flag supplies variables, not
the target. Binding one to the production Worker and pointing its config at
staging is what produced a production deploy carrying
`PUBLIC_SITE_URL=app-staging`. It is kept connected for the PR check and made
inert by replacing its deploy command.

Two consequences worth remembering:

- **Never rename `wrangler.jsonc`.** Cloudflare may offer an auto-PR setting
  `"name": "luminavaultwebapp-staging"` there. That file is the production
  config and carries the `app.luminavault.fyi` and `luminavault.fyi` custom
  domains; renaming it points production deploys at the staging Worker.
- **Staging's build variables live in the Cloudflare dashboard**, not in this
  repo, so they are invisible to code review. `PUBLIC_API_BASE_URL` there still
  points at the _production_ API because `api-staging` has no Ingress — the one
  place that fact is not visible in version control.

## Phase F — launch

1. Set the TestFlight URL in `src/lib/brand/copy.ts` → `APP_LINKS`. The iOS
   button flips from "coming soon" to a live link with no component change.
2. `gh workflow run deploy.yml -f deploy_production=true` — production is
   dispatch-only by design; a push to `main` deploys staging alone.
3. Check `https://app.luminavault.fyi` serves, `/register` completes, and the
   funnel runs end to end against the real API.
4. Announce.

## What is blocking right now

| Blocker                                                                | Who           |
| ---------------------------------------------------------------------- | ------------- |
| Cloudflare API token (no DNS involved — `workers.dev` needs no domain) | you           |
| `api-staging` not deployed — decide D0                                 | you           |
| Multi-audience OAuth change — D1                                       | server change |
| TestFlight URL                                                         | you           |
