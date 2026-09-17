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
// SvelteKit's client output nests route nodes and the rest of the hashed
// bundle under `_app/immutable` (not directly under `client/nodes` — verified
// against this repo's actual build output, not assumed).
const IMMUTABLE = join(ROOT, '.svelte-kit/output/client/_app/immutable');
const NODES = join(IMMUTABLE, 'nodes');
const GENERATED_NODES = join(ROOT, '.svelte-kit/generated/client/nodes');

/**
 * Landing (`/`) — the first paint a stranger gets. Re-measured 2026-09-17
 * against the looked-up node (`nodeIdFor`/`routeNode`, fixed this branch):
 * 3.967 KB gz.
 */
const LANDING_BUDGET_KB = 5.0;
/**
 * `/(app)/home` — the first authenticated page. Re-measured 2026-09-17
 * against the looked-up node (`nodeIdFor`/`routeNode`, fixed this branch):
 * 5.587 KB gz.
 */
const HOME_BUDGET_KB = 7.0;
/** Everything the client could ever download. A ratchet, not a per-page rule. Measured: 0.99 MB gz. */
const TOTAL_BUDGET_MB = 1.25;

function walk(dir: string): string[] {
	return readdirSync(dir).flatMap((entry) => {
		const full = join(dir, entry);
		return statSync(full).isDirectory() ? walk(full) : [full];
	});
}

function gzippedKb(file: string): number {
	return gzipSync(readFileSync(file)).length / 1024;
}

/**
 * The node id for a page, read from SvelteKit's generated re-export rather
 * than written down here.
 *
 * Ids are assigned in route-discovery order, so adding a route anywhere above
 * renumbers everything below it. Hard-coded ids therefore rot silently and
 * the budget keeps passing against whatever page inherited the number — this
 * file spent a release measuring `/chat/[conversationId]` and calling it
 * `/home`.
 */
function nodeIdFor(routeFile: string): number {
	let entries: string[];
	try {
		entries = readdirSync(GENERATED_NODES);
	} catch {
		throw new Error(
			`${GENERATED_NODES} does not exist. The Playwright webServer runs \`npm run build\` before the suite; run it manually if you started the preview yourself.`
		);
	}
	const matches = entries
		.filter((entry) => entry.endsWith('.js'))
		.filter((entry) => readFileSync(join(GENERATED_NODES, entry), 'utf8').includes(routeFile));
	expect(
		matches,
		`expected exactly one generated node for ${routeFile}, got ${matches.join(', ')}`
	).toHaveLength(1);
	return Number(matches[0].replace(/\.js$/, ''));
}

/** SvelteKit names route nodes `<id>.<hash>.js`; the id is stable within a build. */
function routeNode(id: number): string {
	let entries: string[];
	try {
		entries = readdirSync(NODES);
	} catch {
		throw new Error(
			`${NODES} does not exist. The Playwright webServer runs \`npm run build\` before the suite; run it manually if you started the preview yourself.`
		);
	}
	const matches = entries.filter((f) => f.startsWith(`${id}.`) && f.endsWith('.js'));
	expect(
		matches,
		`expected exactly one node file for route ${id}, got ${matches.join(', ')}`
	).toHaveLength(1);
	return join(NODES, matches[0]);
}

test.describe('bundle budget', () => {
	test('the landing route node stays small', () => {
		const size = gzippedKb(routeNode(nodeIdFor('src/routes/+page.svelte')));
		expect(
			size,
			`landing node is ${size.toFixed(1)} KB gz, over the ${LANDING_BUDGET_KB} KB budget`
		).toBeLessThan(LANDING_BUDGET_KB);
	});

	test('the /home route node stays small', () => {
		const size = gzippedKb(routeNode(nodeIdFor('src/routes/(app)/home/+page.svelte')));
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
