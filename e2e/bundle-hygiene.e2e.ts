/**
 * No REST endpoint strings in the production client bundle.
 *
 * `src/lib/parity/page-endpoints.ts` maps each page to the routes it reads.
 * It is documentation, and it used to ship: every `PageHeader` call site
 * passed an `endpoints` array as a prop, so gating the *render* on `dev` left
 * the strings in the bundle as data — `/insights` printed
 * `POST /v1/insights/{id}/dismiss` under its own title. Moving the map into
 * one module behind a single `dev` check lets rollup drop it entirely.
 *
 * The check used to be a manual `grep -r "POST /v1" .svelte-kit/output/client`
 * that nobody ran and that only covered POST. This is that grep, for all five
 * verbs, as a test.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CLIENT_OUTPUT = join(ROOT, '.svelte-kit/output/client');
const SOURCE_MODULE = join(ROOT, 'src/lib/parity/page-endpoints.ts');

/** `GET /v1/…`, `POST /v1/…`, and the `GET/PUT /v1/…` shorthand the map uses. */
const ENDPOINT_STRING =
	/\b(?:GET|POST|PUT|PATCH|DELETE)(?:\/(?:GET|POST|PUT|PATCH|DELETE))*\s+\/v1\//g;

const TEXT_EXTENSIONS = ['.js', '.mjs', '.css', '.html', '.json', '.map', '.txt'];

function walk(dir: string): string[] {
	const out: string[] = [];
	for (const entry of readdirSync(dir)) {
		const full = join(dir, entry);
		if (statSync(full).isDirectory()) out.push(...walk(full));
		else out.push(full);
	}
	return out;
}

test.describe('production bundle hygiene', () => {
	test('the built client contains no HTTP-verb endpoint strings', () => {
		let files: string[];
		try {
			files = walk(CLIENT_OUTPUT);
		} catch {
			throw new Error(
				`${CLIENT_OUTPUT} does not exist. The Playwright webServer runs \`npm run build\` before the suite; run it manually if you started the preview yourself.`
			);
		}

		const textFiles = files.filter((f) => TEXT_EXTENSIONS.some((ext) => f.endsWith(ext)));

		// Guard against a vacuous pass: if the build output were empty or the
		// walk were broken, every assertion below would trivially hold.
		expect(
			textFiles.filter((f) => f.endsWith('.js')).length,
			'no JavaScript in the client build — the output looks wrong, not clean'
		).toBeGreaterThan(20);

		const leaks: string[] = [];
		for (const file of textFiles) {
			const contents = readFileSync(file, 'utf8');
			const matches = contents.match(ENDPOINT_STRING);
			if (matches) {
				leaks.push(`${relative(ROOT, file)}: ${[...new Set(matches)].join(', ')}`);
			}
		}

		expect(
			leaks,
			`endpoint documentation leaked into the client bundle:\n${leaks.join('\n')}`
		).toEqual([]);
	});

	test('the pattern it greps for does match the module that must be tree-shaken', () => {
		// Without this, the test above would keep passing if the regex silently
		// stopped matching anything at all.
		const source = readFileSync(SOURCE_MODULE, 'utf8');
		const matches = source.match(ENDPOINT_STRING) ?? [];
		expect(matches.length).toBeGreaterThan(10);

		const verbs = new Set(matches.map((m) => m.trim().split(/\s+/)[0].split('/')).flat());
		// The map documents more than POST; the old manual grep only caught POST.
		expect(verbs.size).toBeGreaterThan(1);
	});
});
