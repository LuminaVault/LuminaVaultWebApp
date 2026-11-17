import { existsSync, readFileSync } from 'node:fs';

/** `{ "e2e/brain.e2e.ts": 8120 }`: milliseconds of test time per e2e file. */
export type Timings = Record<string, number>;

/** Where CI restores the last recorded timings from its cache. */
export const TIMINGS_FILE = process.env.E2E_TIMINGS_FILE ?? '.ci/e2e-timings.json';

/** A missing or malformed file is "nothing recorded yet", never an error. */
export function readTimings(file: string): Timings {
	if (!existsSync(file)) {
		return {};
	}
	try {
		const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
		if (typeof parsed !== 'object' || parsed === null) {
			return {};
		}
		return Object.fromEntries(
			Object.entries(parsed).filter(
				(entry): entry is [string, number] => typeof entry[1] === 'number'
			)
		);
	} catch {
		return {};
	}
}
