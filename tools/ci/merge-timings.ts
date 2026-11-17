/**
 * `bun tools/ci/merge-timings.ts <dir-of-shard-files> <out>` merges the
 * per-shard timing files of one run into one. Only this run's shards are
 * merged, so a deleted spec drops out by itself.
 */
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { readTimings, type Timings } from './timings.ts';

const [dir, out] = process.argv.slice(2);
if (dir === undefined || out === undefined) {
	throw new Error('usage: merge-timings.ts <dir> <out>');
}

const merged: Timings = {};
for (const name of readdirSync(dir, { recursive: true, encoding: 'utf8' })
	.filter((file) => file.endsWith('.json'))
	.toSorted()) {
	Object.assign(merged, readTimings(path.join(dir, name)));
}
const sorted = Object.fromEntries(
	Object.entries(merged).toSorted(([left], [right]) => left.localeCompare(right))
);
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(sorted, undefined, 2)}\n`);
process.stdout.write(`merged ${Object.keys(sorted).length} e2e files into ${out}\n`);
