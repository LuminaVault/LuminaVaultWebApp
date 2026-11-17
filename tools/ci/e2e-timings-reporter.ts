/**
 * Playwright reporter that records how long each e2e file took, so the next
 * run can fill its shards by time (see e2e-shard.ts). Writes
 * `{ "e2e/x.e2e.ts": ms }` to `E2E_TIMINGS_OUT`; does nothing when that is
 * unset, so it is safe to leave configured everywhere.
 *
 * A file's cost is the sum of its tests' durations across projects and
 * retries, which is what a shard actually pays for it.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { Reporter, TestCase, TestResult } from '@playwright/test/reporter';

export default class E2ETimingsReporter implements Reporter {
	private readonly totals = new Map<string, number>();

	onTestEnd(test: TestCase, result: TestResult): void {
		// Relative to the repository root, the form e2e-shard.ts looks files up by.
		const file = path.relative(process.cwd(), test.location.file).split(path.sep).join('/');
		this.totals.set(file, (this.totals.get(file) ?? 0) + result.duration);
	}

	onEnd(): void {
		const out = process.env.E2E_TIMINGS_OUT;
		if (!out) {
			return;
		}
		const sorted = Object.fromEntries(
			[...this.totals.entries()].toSorted(([left], [right]) => left.localeCompare(right))
		);
		mkdirSync(path.dirname(out), { recursive: true });
		writeFileSync(out, `${JSON.stringify(sorted, undefined, 2)}\n`);
	}

	printsToStdio(): boolean {
		return false;
	}
}
