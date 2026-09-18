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

Use this FIRST to discover all available documentation sections. Returns a structured list with titles, use_cases, and paths.
When asked about Svelte or SvelteKit topics, ALWAYS use this tool at the start of the chat to find relevant sections.

### 2. get-documentation

Retrieves full documentation content for specific sections. Accepts single or multiple sections.
After calling the list-sections tool, you MUST analyze the returned documentation sections (especially the use_cases field) and then use the get-documentation tool to fetch ALL documentation sections that are relevant for the user's task.

### 3. svelte-autofixer

Analyzes Svelte code and returns issues and suggestions.
You MUST use this tool whenever writing Svelte code before sending it to the user. Keep calling it until no issues or suggestions are returned.

### 4. playground-link

Generates a Svelte Playground link with the provided code.
After completing the code, ask the user if they want a playground link. Only call this tool after user confirmation and NEVER if code was written to files in their project.
