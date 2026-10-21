## Project Configuration

- **Language**: TypeScript
- **Package Manager**: bun
- **Add-ons**: prettier, eslint, vitest, playwright, tailwindcss, sveltekit-adapter, better-auth, mdsvex, paraglide, storybook, mcp, drizzle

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
