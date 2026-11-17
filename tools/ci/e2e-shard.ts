/**
 * `bun tools/ci/e2e-shard.ts <index> <total>` prints the e2e files of one
 * shard, one per line, for `playwright test` to take as arguments.
 *
 * Playwright's own `--shard` splits by test count, so one shard can end up
 * with all the slow specs. This splits by the time each file took on the last
 * run of `main` (see e2e-timings-reporter.ts), falling back to an even spread
 * when nothing has been recorded.
 */
import { readdirSync } from 'node:fs';

import { planShards } from './shards.ts';
import { readTimings, TIMINGS_FILE } from './timings.ts';

const E2E_DIR = 'e2e';

const [indexArg, totalArg] = process.argv.slice(2);
const index = Number(indexArg);
const total = Number(totalArg);
if (!Number.isInteger(index) || !Number.isInteger(total) || index < 1 || index > total) {
	throw new Error('usage: e2e-shard.ts <index> <total>, with 1 <= index <= total');
}

const timings = readTimings(TIMINGS_FILE);
const files = readdirSync(E2E_DIR, { recursive: true, encoding: 'utf8' })
	.filter((file) => /\.e2e\.(ts|js)$/.test(file))
	.map((file) => `${E2E_DIR}/${file.split('\\').join('/')}`)
	.toSorted()
	.map((path) => ({ path, durationMs: timings[path] }));

const plan = planShards(files, total);
for (const [position, shard] of plan.entries()) {
	process.stderr.write(
		`shard ${position + 1}/${total}: ${shard.files.length} files, ~${Math.round(shard.totalMs / 1000)}s\n`
	);
}
process.stdout.write(`${(plan[index - 1]?.files ?? []).join('\n')}\n`);
