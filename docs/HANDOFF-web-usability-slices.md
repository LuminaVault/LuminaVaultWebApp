# Hand-off — web usability slices

**Branch:** `feat/web-usability-slices` (also checked out as `worktree-web-usability-slices`)
**Base:** `origin/main` at `7af80a8` — merged in, so this includes PR #21 (the free-tier types)
**Plan:** `docs/superpowers/plans/2026-09-11-web-usability-slices.md`

Nothing is pushed, nothing is tagged, nothing is merged. You run the push and the merge.

## How to pick this up

The work was built in a git worktree under `.claude/worktrees/`, which is disposable. The branch is not:

```sh
cd ~/Work/production/apps/lumina/LuminaVaultWebApp
git checkout feat/web-usability-slices
npm install --legacy-peer-deps   # bun is not installed on this machine; CI uses it
```

`feat/web-usability-slices` and `worktree-web-usability-slices` point at the same commit. Use the first; the second is the worktree's own ref and can be deleted once you're done with it.

To open a PR:

```sh
git push -u origin feat/web-usability-slices
gh pr create --base main --title "Web usability: session, PWA, SEO, account surfaces, bundle weight"
```

## What this branch does

Closes the non-deploy gaps between the web app and a stranger being able to use it.

| Area    | Change                                                                                                                                                                                                                                                                                |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Session | Refresh token moved `sessionStorage` → `localStorage`, so a second tab or a browser restart no longer dumps the user at `/login` (audit W-04). Tokens left in the old per-tab location are migrated once — moved, not copied.                                                         |
| PWA     | `manifest.webmanifest`, three real icons, and a service worker with an offline shell. The README's "PWA" claim is now true. The worker never caches `/v1/*` (those responses are bearer-scoped) and is network-first for navigation so a deploy is never pinned behind a stale cache. |
| SEO     | Canonical URL, absolute `og:image` — a relative path broke every link preview — and a prerendered `/sitemap.xml`. New `PUBLIC_SITE_URL` env var.                                                                                                                                      |
| Account | `/settings/billing` (reads `GET /v1/auth/me/billing`), `/settings/account` with account deletion (`DELETE /v1/account`, which Apple requires), and a working vault export (`GET /v1/vault/export`, which had shipped since HER-91 with no caller on the web).                         |
| Bundle  | chart.js and three.js no longer load eagerly on `/home`.                                                                                                                                                                                                                              |

### The measured result

From real build output, not estimated:

|                    | Before      | After                  |
| ------------------ | ----------- | ---------------------- |
| `/home` route node | 73,791 B gz | **11,616 B gz** (−84%) |
| Landing route node | —           | 3,407 B gz             |
| Total client JS    | —           | 0.99 MB gz             |

### Two correctness details worth knowing

- **Billing copy leads on `enforcementEnabled`.** Your server ships its entitlement checker with enforcement off. The page says "Everything is unlocked during the beta" rather than claiming a tier limit the server is not applying — a claim a user could disprove in one click.
- **Account deletion is refused by the view model, not just by a disabled button.** A `disabled` attribute is removable in devtools; `deleteAccount()` re-checks the typed confirmation itself before issuing the request, and the local session is cleared only _after_ the server confirms, so a failed delete cannot sign you out of an account that still exists.

## Before you merge — read this

**1. `PUBLIC_SITE_URL` must be set wherever you build, or canonical tags lie.**

Registered in `.github/workflows/ci.yml` and in both jobs of `deploy.yml`, with staging and production getting different values. An unset value falls back to the hardcoded production origin — correct for production, **wrong for staging**, where it would advertise production URLs as canonical.

**2. `static/robots.txt` hardcodes the production sitemap URL.**

A static file cannot read an env var, so a staging deploy advertises production's sitemap. Low impact (staging isn't a crawl target), but real. The fix, if you want it, is to make `robots.txt` a prerendered route the way `sitemap.xml` now is.

**3. Two things the plan intended that I deliberately did not do.**

- **The bun/npm lockfile consolidation.** The plan had Task 10 delete `package-lock.json` and rewrite `package.json` scripts to `bun run`. bun is not installed on this machine, so neither direction could be verified locally — and I would not ship an unverified package-manager switch into the workflow that is already your launch blocker. Both lockfiles remain; audit finding W-09 is unchanged from today.
- **Removing `sanitize-html` from `package.json`.** Removing a dependency changes `package.json` so `bun.lock` no longer matches, and CI runs `bun install --frozen-lockfile`. I can't regenerate `bun.lock` without bun, so the entry stays. It costs nothing at runtime — once nothing imports it, rollup drops it from the client bundle, which is where the weight was. Prune it when you're somewhere with bun.

**4. The `sanitize-html` → DOMPurify swap was deferred, and deliberately so.**

The plan's Task 9 swaps the chat sanitizer to DOMPurify (which is already a dependency, imported nowhere) and drops ~66 KB gz from the chunk that rides chat, brain, today and vault.

I did not run it. DOMPurify needs a real DOM, so its tests can only live in the vitest `client` project — which cannot launch Chromium on this machine — and the swap also breaks the existing node-mode markdown tests, which call `renderChatMarkdown` finalized. That combination means changing your **XSS sanitization boundary** with nothing executable verifying it, immediately before a merge. The size win is real but secondary: that chunk is on authenticated pages, not the landing or `/home` path this branch already cut by 84%.

The full task text — code, tests, and the `DOMPurify.isSupported` guard that stops it degrading into a silent passthrough when there is no DOM — is written out in `docs/superpowers/plans/2026-09-11-web-usability-slices.md` under "Task 9". Run it once Chromium works again. Note that removing `sanitize-html` from `package.json` is still blocked by the lockfile problem described above.

**5. `src/lib/brand/legal.ts` still contains `{{LEGAL_ENTITY}}`.**

Untouched, as agreed — it needs your registered entity name. The privacy and terms pages ship with that literal string until you fill it in.

## What is verified, and what is not

Verified here:

- `npm run check` — 0 errors (7 warnings pre-exist in `BrainCoreSphere.svelte` and `SpaceEditorForm.svelte`)
- `npm run lint` — clean
- Node-project unit tests — all passing
- `npm run build` — succeeds; sitemap contents confirmed against three different `PUBLIC_SITE_URL` values, including unset

**Not verified — re-run these:**

- **The Playwright e2e suite** and **the vitest `client` (browser) project.** Chromium could not launch on this machine for most of this session:

  ```
  FATAL:base/apple/mach_port_rendezvous_mac.cc:159 Check failed: kr == KERN_SUCCESS.
  bootstrap_check_in org.chromium.Chromium.MachPortRendezvousServer.<pid>: unknown error code (141)
  ```

  It is a machine condition, not a code defect — both suites ran fine earlier in the same session, on this same code. I first assumed system load (it peaked above 30), but it kept failing after the load fell back to single digits, so it is a stuck macOS bootstrap namespace rather than contention. **A reboot should clear it.** After you restart, run:

  ```sh
  npm run test:e2e                                    # Playwright
  PUBLIC_API_BASE_URL=http://127.0.0.1:8080 \
    npx vitest run --project client                   # browser-mode unit tests
  ```

  If they pass, the branch is fully verified. If something fails there, it is a genuine finding — this is the one area nobody has executed.

**A real gap in the project's test setup, independent of this branch:** `npm run test:unit` **exits 0 even when the browser project fails to launch and runs nothing.** One run here reported "Test Files 32 passed (38)" and "225 passed" with six files never executed and a zero exit code. Any CI step running `bun run test:unit` will go green having never run them. Worth fixing on its own.

## Deploy is still blocked on you, and not by this branch

Neither of these is code:

1. **`CLOUDFLARE_API_TOKEN` is expired.** Every `Deploy` run has failed since 14 Aug with `Failed to automatically retrieve account IDs… authentication may have expired`. Rotate it with Workers Scripts:Edit + Account Settings:Read.
2. **`luminavault.fyi` nameservers are still on Namecheap** (`dns1.registrar-servers.com`), not Cloudflare. `wrangler.jsonc` binds `app.luminavault.fyi` as a custom domain, which cannot activate until the zone is on Cloudflare. `app.luminavault.fyi` does not currently resolve at all.

Until both are done, this branch changes nothing a stranger can see.
