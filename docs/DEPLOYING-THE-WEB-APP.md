# Getting the web app live

Nothing about the web app is deployed today, and that is deliberate — it waits
on the iOS app leaving TestFlight. This is the setup that has to happen when
that changes, written down so none of it has to be rediscovered.

Everything below was verified against this repo and live DNS on 2026-09-11.
Two items are flagged as unverified where they depend on Cloudflare's current
plan rules.

## Where things actually stand

| Thing                           | State                                                                  |
| ------------------------------- | ---------------------------------------------------------------------- |
| `main`                          | Green. CI passes: 58 e2e, 248 unit, typecheck, build                   |
| `Deploy` workflow               | Has **never** succeeded — 17 runs, 17 failures since 2026-07-24        |
| `CLOUDFLARE_API_TOKEN`          | Invalid since the day it was set. `Authentication error [code: 10000]` |
| `app.luminavault.fyi`           | No DNS record exists                                                   |
| `app-staging.luminavault.fyi`   | No DNS record exists                                                   |
| `luminavault.fyi` nameservers   | Namecheap (`dns1/dns2.registrar-servers.com`)                          |
| GitHub `production` environment | Does not exist; cannot be gated on the current plan                    |

The Deploy failure is not a regression and not an expiry. The first run after
the secrets were created (2026-07-25) already returned the same auth error, so
the stored credential has never been a working one.

## Step 1 — Fix the Cloudflare token

This is the only step that unblocks a staging deploy, and it is independent of
every DNS decision below.

Most likely reason the current value fails, in order:

1. A **Global API Key** was pasted into `CLOUDFLARE_API_TOKEN`. That key is used
   as `CLOUDFLARE_API_KEY` + `CLOUDFLARE_EMAIL` instead, and misusing it as a
   token produces exactly `code: 10000`.
2. The token belongs to a different account than `CLOUDFLARE_ACCOUNT_ID`.
3. A trailing newline or space in the secret value.

Create a token with exactly these scopes — derived from what `wrangler.jsonc`
and `wrangler.staging.jsonc` actually call:

| Scope                                | Why                                                                  |
| ------------------------------------ | -------------------------------------------------------------------- |
| Account → **Workers Scripts: Edit**  | `wrangler deploy`, plus the `assets` upload both configs declare     |
| Account → **Account Settings: Read** | account resolution; its absence is the second error line in the logs |

Do **not** add Zone scopes yet. A Cloudflare token can only carry zone
permissions for zones hosted in Cloudflare, and `luminavault.fyi` is not one.
Those become relevant only under Option A below.

Under **Account Resources**, pick the account whose ID is in
`CLOUDFLARE_ACCOUNT_ID`.

Verify the token _before_ storing it — this is the step that was skipped last
time and cost six weeks of red builds:

```sh
read -rs CF
curl -s https://api.cloudflare.com/client/v4/user/tokens/verify \
  -H "Authorization: Bearer $CF" | python3 -m json.tool
```

Expect `"success": true` and `"status": "active"`. Then confirm it can reach
the account whose ID is in the secret:

```sh
curl -s "https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/workers/scripts" \
  -H "Authorization: Bearer $CF" | head -c 400
```

Store it whitespace-safe, then deploy:

```sh
printf %s "$CF" | gh secret set CLOUDFLARE_API_TOKEN --repo LuminaVault/LuminaVaultWebApp
gh workflow run deploy.yml --repo LuminaVault/LuminaVaultWebApp
```

The same secret clears the `Preview upload failed (check CLOUDFLARE_API_TOKEN
scopes)` warning in CI, since PR previews call `wrangler versions upload`.

After this, staging publishes to `luminavaultwebapp-staging.<subdomain>.workers.dev`
(both configs set `workers_dev: true`). That URL is enough to demo the web app
without touching DNS at all.

## Step 2 — Decide the DNS question

`wrangler.jsonc:20` declares:

```jsonc
"routes": [{ "pattern": "app.luminavault.fyi", "custom_domain": true }]
```

A Workers **Custom Domain** can only be created for a zone Cloudflare hosts.
While `luminavault.fyi` stays on Namecheap nameservers, the production job
fails no matter how good the token is.

### Option A — Move the zone to Cloudflare (needed for `app.luminavault.fyi`)

Add `luminavault.fyi` as a zone in Cloudflare (Free plan is sufficient), let it
import the records, then change the nameservers at Namecheap to the pair
Cloudflare assigns.

**Recreate these before flipping the nameservers.** Cloudflare's importer
usually finds them, but confirm each one by hand — this is the whole risk of
the migration, and `api.luminavault.fyi` is serving the iOS app:

| Record                          | Current value                                        | Note                                        |
| ------------------------------- | ---------------------------------------------------- | ------------------------------------------- |
| `luminavault.fyi` AAAA          | `2a01:4f8:c015:c938::`                               | apex is **IPv6-only**; there is no A record |
| `api.luminavault.fyi` A         | `178.105.244.185`                                    | backend VPS                                 |
| `api-staging.luminavault.fyi` A | `178.105.244.185`                                    | backend VPS                                 |
| `luminavault.fyi` MX            | `eforward1..5.registrar-servers.com`                 | Namecheap Email Forwarding                  |
| `luminavault.fyi` TXT           | `v=spf1 include:spf.efwd.registrar-servers.com ~all` | SPF for the above                           |
| `luminavault.fyi` CAA           | `0 issue "letsencrypt.org"`                          | see warning below                           |

Three things that will bite:

- **Email forwarding dies.** Namecheap's free Email Forwarding only works while
  the domain uses Namecheap's own DNS. Moving nameservers to Cloudflare stops
  mail to any `@luminavault.fyi` address. Cloudflare Email Routing is the free
  replacement, but it must be set up deliberately, and the MX + SPF records
  above get replaced by Cloudflare's own.
- **The CAA record can block certificate issuance.** It currently permits only
  `letsencrypt.org`. Cloudflare's Universal SSL does not always issue from Let's
  Encrypt, so this should be widened to include Cloudflare's CAs or removed
  before the flip, or TLS may fail to provision. _(Exact current CA list is
  unverified — check Cloudflare's SSL/TLS docs at the time of the migration.)_
- **Keep `api*` records DNS-only (grey cloud).** Proxying the Swift API through
  Cloudflare changes TLS termination, timeouts and WebSocket behaviour. Nothing
  about the backend has been tested behind the proxy; leave it unproxied unless
  that is a separate, deliberate piece of work.

Once the zone is live in Cloudflare, add `app.luminavault.fyi` (and
`app-staging.luminavault.fyi`, which the staging `PUBLIC_SITE_URL` already
points at) as Workers Custom Domains, and add Zone → **DNS: Edit** and Zone →
**Workers Routes: Edit** on `luminavault.fyi` to the API token.

### Option B — Stay on Namecheap

Then `custom_domain: true` cannot be used, and the app lives at its
`*.workers.dev` URL. Pointing a Namecheap CNAME at `workers.dev` does **not**
work — Workers will not serve a custom Host that way.

The other route is Cloudflare's partial (CNAME) zone setup, which lets an
external DNS provider stay authoritative, but that is a paid-plan feature.
_(Plan requirement unverified — confirm before relying on it.)_

If staying on Namecheap, remove the `routes` block from `wrangler.jsonc` so the
production job stops attempting something that cannot succeed.

**Recommendation:** Option A. It is free, it is the only path to
`app.luminavault.fyi`, and the config is already written for it. The real cost
is the email-forwarding migration, not the DNS move.

> **Update (2026-09-12):** the production gate described below has landed —
> `deploy.yml` now runs production only from an explicit `workflow_dispatch`
> with `deploy_production=true`. The section is kept for the reasoning.
>
> See [`LAUNCH-RUNBOOK.md`](./LAUNCH-RUNBOOK.md) for the full ordered sequence
> to launch, including OAuth, passkeys and the remaining parity work.

## Step 3 — Gate production before it can run

`deploy.yml` claims the production job is gated by a GitHub Environment with a
required reviewer. That environment does not exist, and it cannot be created
with protection rules on this repo's plan — required reviewers need a public
repo or Pro/Team. Creating it returns:

```
422 Failed to create the environment protection rule. Please ensure the
billing plan supports the required reviewers protection rule.
```

Right now this is harmless: `production` needs `staging`, staging always fails,
so production never runs. **The moment the token is fixed that stops being
true**, and GitHub will auto-create an unprotected `production` environment and
deploy straight to the production worker.

Make the dispatch itself the gate — free, and honest about what is enforcing it:

```yaml
on:
  push:
    branches: [main]
  workflow_dispatch:
    inputs:
      deploy_production:
        description: 'Also deploy production (app.luminavault.fyi)'
        type: boolean
        default: false

jobs:
  production:
    needs: staging
    if: github.event_name == 'workflow_dispatch' && inputs.deploy_production
```

Delete the stale "required reviewer" comment at the top of the file with it.

## Order of operations

1. Change the production job to dispatch-only (Step 3). Do this **first** — it
   is the only thing standing between a fixed token and an unguarded production
   deploy.
2. Create and verify a new Cloudflare token, store it, deploy staging (Step 1).
3. Confirm staging on its `workers.dev` URL.
4. Decide DNS (Step 2). If Option A, migrate the zone — email forwarding and
   CAA are the parts that need care.
5. Add the Workers Custom Domains, widen the token with the two Zone scopes.
6. Dispatch a production deploy.

## Loose ends

- `PUBLIC_SITE_URL` for staging is `https://app-staging.luminavault.fyi`, which
  currently resolves to nothing. Staging's canonical and `og:url` tags point at
  a dead host until that DNS exists. Harmless while staging is private; fix it
  before anyone crawls it.
- `CLOUDFLARE_ACCOUNT_ID` has never been proven correct either, since no request
  using it has ever authenticated. Verify it with the `workers/scripts` call in
  Step 1 rather than assuming it is fine.
- A deferred DOMPurify swap is recorded in `HANDOFF-web-usability-slices.md`.
- `api-staging.luminavault.fyi` returns **404 from Traefik even with TLS
  bypassed** — no Ingress claims that host, so the staging API is not deployed.
  The self-signed cert is a symptom, not the cause. A staging web deploy would
  therefore fail every API call in the browser; see `LAUNCH-RUNBOOK.md` D0.
