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

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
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
// Where SvelteKit writes its per-route re-exports moved in a SvelteKit update:
// `generated/build/client/nodes` now, `generated/client/nodes` before. Take whichever this build produced so the budget can't silently
// depend on one layout.
const GENERATED_NODES =
	[
		join(ROOT, '.svelte-kit/generated/build/client/nodes'),
		join(ROOT, '.svelte-kit/generated/client/nodes')
	].find((dir) => existsSync(dir)) ?? join(ROOT, '.svelte-kit/generated/build/client/nodes');

/**
 * Landing (`/`) — the first paint a stranger gets. Re-measured 2026-09-17
 * against the looked-up node (`nodeIdFor`/`routeNode`, fixed this branch):
 * 3.967 KB gz.
 */
const LANDING_BUDGET_KB = 5.0;
/**
 * `/(app)/home` — the first authenticated page.
 *
 * Raised from 7.0 to 8.0 on 2026-09-18, for the guided-start wiring. Both
 * halves of that sentence are worth keeping:
 *
 *  - The recorded measurement here (5.587 KB, 2026-09-17) was already stale:
 *    the node measured **6.905 KB** on the commit before this slice, so the
 *    7.0 ceiling had 0.1 KB of headroom, not the 1.4 KB it looks like. A
 *    number written in a comment does not re-measure itself; this one drifted
 *    by 1.3 KB without failing anything.
 *  - The card itself (`GuidedStartCard`) is a dynamic import and is *not* in
 *    this node — only the wiring is: the store handle, the shared
 *    card/news-strip predicate, the lazy-import slot, the celebration timer
 *    and the four callbacks. That is **7.539 KB**, measured after the change.
 *
 * Lazy-loading `NewsTickerStrip` as well takes it to 7.019 KB, which is still
 * over 7.0 — the ceiling had to move either way, so the strip stayed static
 * rather than buying a second chunk request for every returning user.
 *
 * Re-measured 2026-09-18 for Hermie's reactions: **7.375 KB before, 7.383 KB
 * after** — eight bytes, because everything the reactions added lives in the
 * two lazily-loaded chunks and not in this node (`HermieMascot` is 0.56 KB gz
 * of JS and 0.94 KB gz of CSS, both fetched with the card or the spotlight). The
 * ceiling did not move and did not need to. Note the 7.539 recorded above is
 * 0.16 KB adrift of a rebuild of the same tree, which is the same lesson this
 * comment block already teaches: trust the measurement, not the note.
 *
 * Re-measured 2026-10-16 for "Your week" and "Connects to N": **7.881 KB
 * before, 7.954 KB after**. The strip and the recap dialog are both dynamic
 * imports, and the save toast lives in `#lib/capture/announce.ts`, which the
 * capture sheet shares, so only the lazy-import slot is in this node; moving
 * the composer's two pure helpers into `capture.ts` paid for part of it.
 * Headroom is now under 0.05 KB — the next addition here has to be lazy.
 *
 * Re-measured 2026-10-16 for "To revisit": **7.955 KB before, 7.965 KB
 * after**. A second `import()` slot in this node for the card measured
 * 8.038 — each slot carries its own preload list — and one chunk holding
 * the strip and the card measured 7.987, because the card's dependencies
 * lengthened that list. So the route now loads `HomeExtras` (the strip,
 * statically) through the one slot "Your week" already had, and the card
 * is a dynamic import from inside that chunk. The +0.01 is the slot's new
 * chunk name and the glance tile reading `/v1/me/resurface`.
 *
 * Raised from 8.0 to 8.5 on 2026-10-20 for the Community board, which adds
 * nothing to this node: its raw size went *down* 9 bytes, but gzip grew 47
 * bytes (7.98 → 8.01 KB on main → branch) because three new routes renamed
 * the chunks this node preloads and the new names compress worse. With 0.02
 * KB of headroom, any route added anywhere was going to trip this; 8.5 buys
 * room for that churn. Lazy-load anything new on Home all the same.
 *
 * Re-measured 2026-10-20 for "Confirm what I learned": **8.012 KB before,
 * 8.013 KB after**. The row is a dynamic import from inside `HomeExtras`,
 * like the "To revisit" card, so nothing new sits in this node.
 *
 * Re-measured 2026-10-20 for the morning "Your brief" row: **8.013 KB
 * before, 8.012 KB after**. Another dynamic import from inside
 * `HomeExtras`; the byte it lost is chunk-name churn from the new
 * `/today/brief` route.
 *
 * Re-measured 2026-10-21 for the pre-meeting brief: **7.991 KB before,
 * 7.989 KB after**. The "Next meeting" card and the `?meeting=` dialog live
 * on `/today` only; nothing was added to `/home`.
 */
const HOME_BUDGET_KB = 8.5;
/**
 * Everything the client could ever download. A ratchet, not a per-page rule.
 * Measured: 1.05 MB gz (2026-09-18).
 *
 * Raised from 1.25 to 1.35 on 2026-11-16 for the note editor (backlog E5.2).
 * Before: ~1.23 MB gz on main. The first cut used CodeMirror's `basicSetup`
 * and `lang-markdown` and measured 1.41 MB; trimmed to view/state/commands/
 * language plus the bare `@lezer/markdown` parser, it is **1.32 MB**, about
 * 95 KB gz of editor. All of it is behind dynamic imports in
 * `MarkdownEditor.svelte`, fetched only when someone clicks Edit, so no page's
 * first load grew.
 *
 * Raised from 1.35 to 1.37 on 2026-11-18 for the properties table (backlog
 * E8.4 part 2). main with in-place editing (#146) measured 1.3526 MB in CI;
 * the table is one route node, 8.8 KB gz, loaded only on /vault/table, so
 * again no page's first load grew. 1.37 leaves ~10 KB for the next change
 * to justify itself.
 *
 * Raised from 1.37 to 1.38 on 2026-11-19 for the merge view on a save
 * conflict (backlog E5.2). main (8936c1e, after the Notion import) measured
 * **1.3651 MB**, so only ~5 KB was left. `@codemirror/merge` is one 7.5 KB gz
 * chunk, imported only when a save meets a newer version (412), and the
 * conflict handling adds 0.76 KB to the /vault node: **1.3735 MB**. Live
 * preview (1.4 KB gz, also lazy) on top measures ~1.375. Landing and /home
 * unchanged.
 */
const TOTAL_BUDGET_MB = 1.38;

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
