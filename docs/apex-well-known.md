# `/.well-known/` on the apex (`luminavault.fyi`)

These files exist so `luminavault.fyi` — the WebAuthn relying-party ID — can
prove itself to Apple. They are served as static assets, which means the
ASSETS binding answers before the SvelteKit worker runs, so the apex→app
redirect in `src/hooks.server.ts` never sees these paths. That ordering is
load-bearing: Apple does not follow redirects when fetching either file, and a
302 fails verification silently.

## `apple-app-site-association`

Backs `webcredentials:` in the iOS app's entitlement, which is what lets a
passkey created on the web be offered on device and vice versa. It must be
served with `Content-Type: application/json` (set in `/_headers`) and no
redirect.

The two app IDs are `<TEAM_ID>.<bundle ID>` for Release and Beta. Debug is
omitted: it runs against localhost and has no reason to appear on the
production apex.

Keep in sync with:

- `LuminaVaultClient.xcodeproj` bundle identifiers and `DEVELOPMENT_TEAM`
- `LuminaVaultServer/Sources/App/App+build.swift`, which serves its own copy on
  `api.luminavault.fyi` — that one predates the RP-ID move and only lists
  Release.

## `apple-developer-domain-association.txt` — still missing

Sign in with Apple on the web needs a second file here, downloaded from the
Apple Developer console when the Services ID is registered. It cannot be
fabricated. Until it is added, Apple will not verify `luminavault.fyi` and the
web Apple sign-in flow cannot be enabled.

## The apex→app redirect is not wired up yet

`src/lib/apex/canonical-host.ts` holds the decision — which host counts as the
apex, and which paths must never be redirected — with unit tests. It is not
called from `src/hooks.server.ts`.

The hook version of it could not be made to fire under `wrangler dev`: the
handler ran (verified with a temporary debug header) and `event.url.href` read
back as the apex, but `isApexHost` still took the false branch. That was not
explained, so the redirect was left out rather than shipped unverified.

Until it is wired up, the apex serves the app itself. That is harmless — every
page's canonical and `og:url` come from `PUBLIC_SITE_URL`, which is
`https://app.luminavault.fyi` — but it does mean two hosts serve the same pages.

Nothing about Apple verification depends on the redirect. The `.well-known`
files are static assets, answered by the ASSETS binding before any hook runs,
and both are verified to return 200 with no `Location` header.

### Recommended: do the redirect in Cloudflare, not in the app

Ruled out while investigating: `wrangler dev` does _not_ rewrite the Host
header, with or without `--assets` — a bare probe worker sees
`host: luminavault.fyi` and `request.url` of `http://luminavault.fyi/…` in both
modes. So the discrepancy is somewhere inside SvelteKit's request handling, not
in the dev server.

Rather than keep chasing it, the redirect is better expressed as a Cloudflare
**Single Redirect** rule on the zone:

- when `http.host eq "luminavault.fyi"` or `"www.luminavault.fyi"`
- and **not** `starts_with(http.request.uri.path, "/.well-known/")`
- → 302 to `https://app.luminavault.fyi` with the path and query preserved

Host-level canonicalisation is edge configuration by nature; putting it there
keeps it out of the request path of every page render, and it is visible to
anyone reading the zone rather than buried in a hook. `canonical-host.ts` then
becomes the executable specification of that rule — its tests state exactly
which hosts and which paths the rule must and must not match.
