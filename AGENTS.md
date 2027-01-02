## UI spec

Treat `../docs/design/DESIGN.md` and `../docs/design/luminavault-design-spec.html` as the canonical UI spec. Primary theme is neutral Graphite dark, with Warm Paper light. The only accent is Mineral Teal. No gradients, sparkles, or box-in-a-box cards.

That spec wins over generic UI defaults. Use its semantic tokens for color, spacing, type, and radius. Do not hardcode hex values in components. Inter is the configured UI face. JetBrains Mono is for code and shortcuts only.

Before finishing UI work:

- Confirm empty, loading, error, and long-text states.
- Confirm icon-only controls have an accessibility label and a visible focus ring.
- Report which states and breakpoints you could not verify visually.

## Project Configuration

- **Language**: TypeScript
- **Package Manager**: bun
- **Add-ons**: prettier, eslint, vitest, playwright, tailwindcss, sveltekit-adapter, better-auth, mdsvex, paraglide, storybook, mcp, drizzle

## Guided onboarding — read the contract, and never set a latch

The cross-platform contract is `LuminaVaultShared/docs/guided-start.md` (the
sibling repo). iOS and a future Android client read the same document, so step
ids, copy, targets and the visibility rule are not this repo's to change alone.

- `firstCaptureCompleted`, `firstKBCompileCompleted` and `firstQueryCompleted`
  are latched by the server. This client polls them and never writes them. The
  only `PATCH /v1/onboarding` this app sends is the dismissal.
- `/v1/onboarding` is vault-scoped through `X-Vault-ID`. The guided store is a
  module singleton keyed on the active vault precisely because it is mounted
  above the boundary that remounts every other view model on a switch. Pass
  `session.activeVaultId` and nothing else.
- The completion event fires at the end of the celebration, not at the latch,
  and the four-second window that costs is a deliberate, documented hole. Read
  the note on `CELEBRATION_MS` before changing it.
- `guided-start-steps.ts` transcribes the contract. Routes are ours alone and
  live in `guide-routes.ts`, because iOS switches tabs and Android uses a
  NavController.

---

You are able to use the Svelte MCP server, where you have access to comprehensive Svelte 5 and SvelteKit documentation. Here's how to use the available tools effectively:

## Available Svelte MCP Tools:

### 1. list-sections

Lists documentation sections (titles, use_cases, paths). Use it when a Svelte or SvelteKit question needs docs you don't already have.

### 2. get-documentation

Retrieves full documentation content for specific sections. Accepts single or multiple sections.
Fetch the sections whose use_cases match the task.

### 3. svelte-autofixer

Analyzes Svelte code and returns issues and suggestions.
Run it on Svelte code you write and fix the issues it reports; suggestions are optional.

### 4. playground-link

Generates a Svelte Playground link with the provided code.
Offer a playground link only for code not written to project files, and only create it if the user says yes.
