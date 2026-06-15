import { describe, expect, it } from 'vitest';
import { slugifyName } from './slug';

describe('slugifyName', () => {
	it('lowercases and hyphenates', () => {
		expect(slugifyName('My Cool Space')).toBe('my-cool-space');
	});

	it('strips leading and trailing dashes', () => {
		expect(slugifyName('  ---Hello---  ')).toBe('hello');
	});

	it('truncates to 64 chars', () => {
		const long = 'a'.repeat(80);
		expect(slugifyName(long).length).toBe(64);
	});
});
