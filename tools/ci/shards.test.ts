import { describe, expect, test } from 'bun:test';

import { estimateFor, planShards } from './shards.ts';

describe('planShards', () => {
	test('every file lands in exactly one shard', () => {
		const files = Array.from({ length: 23 }, (_, index) => ({
			path: `e2e/${index}.e2e.ts`,
			durationMs: (index * 37) % 11
		}));
		const planned = planShards(files, 4).flatMap((shard) => shard.files);
		expect(planned.toSorted()).toEqual(files.map((file) => file.path).toSorted());
	});

	test('balances by time, not by count', () => {
		const shards = planShards(
			[
				{ path: 'slow', durationMs: 90 },
				{ path: 'a', durationMs: 30 },
				{ path: 'b', durationMs: 30 },
				{ path: 'c', durationMs: 30 }
			],
			2
		);
		expect(shards.map((shard) => shard.totalMs)).toEqual([90, 90]);
		expect(shards[0]?.files).toEqual(['slow']);
	});

	test('is deterministic regardless of input order', () => {
		const files = [
			{ path: 'a', durationMs: 5 },
			{ path: 'b', durationMs: 5 },
			{ path: 'c', durationMs: 9 },
			{ path: 'd' }
		];
		expect(planShards(files, 3)).toEqual(planShards(files.toReversed(), 3));
	});

	test('a file with no record costs the median of the known ones', () => {
		expect(estimateFor([10, 30, 20])).toBe(20);
		expect(estimateFor([10, 20])).toBe(15);
		const [first, second] = planShards(
			[{ path: 'new' }, { path: 'x', durationMs: 10 }, { path: 'y', durationMs: 30 }],
			2
		);
		expect(first?.totalMs).toBe(30);
		expect(second?.totalMs).toBe(30);
	});

	test('with nothing recorded, files spread evenly', () => {
		const shards = planShards(
			Array.from({ length: 6 }, (_, index) => ({ path: `f${index}` })),
			3
		);
		expect(shards.map((shard) => shard.files.length)).toEqual([2, 2, 2]);
	});

	test('rejects a shard count that is not a positive integer', () => {
		expect(() => planShards([], 0)).toThrow(RangeError);
		expect(() => planShards([], 1.5)).toThrow(RangeError);
	});
});
