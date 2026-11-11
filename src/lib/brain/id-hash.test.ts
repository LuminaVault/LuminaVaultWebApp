import { describe, expect, it } from 'vitest';
import * as layout from './constellation-layout';
import { hashID, mix32 } from './id-hash';

describe('hashID', () => {
	it('is FNV-1a over UTF-16 code units', () => {
		// Published FNV-1a 32-bit test vectors.
		expect(hashID('')).toBe(0x811c9dc5);
		expect(hashID('a')).toBe(0xe40c292c);
		expect(hashID('foobar')).toBe(0xbf9cf968);
	});

	it('keeps the values every saved layout and placement depends on', () => {
		expect(hashID('note-1')).toBe(0x6b0e4893);
		expect(hashID('AAAAAAAA-0000-4000-8000-000000000002')).toBe(0x87f63a87);
		expect(hashID('a', 7)).toBe(0x6600a092);
	});
});

describe('mix32', () => {
	it('is the Murmur3 finaliser, unsigned', () => {
		expect(mix32(0)).toBe(0);
		expect(mix32(1)).toBe(0x514e28b7);
		expect(mix32(2)).toBe(0x30f4c306);
		expect(mix32(0xffffffff)).toBe(0x81f16f39);
		expect(mix32(123456789)).toBe(0xba60d89a);
	});
});

describe('constellation-layout', () => {
	it('still exports the same hash functions', () => {
		expect(layout.hashID).toBe(hashID);
		expect(layout.mix32).toBe(mix32);
	});
});
