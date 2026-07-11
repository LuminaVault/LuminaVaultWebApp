import { describe, expect, it } from 'vitest';
import { chooseExecution } from './hybrid-execution';

describe('chooseExecution', () => {
	it('never sends Private turns to cloud', () => {
		expect(chooseExecution('private', false, true)).toBe('unavailable');
		expect(chooseExecution('private', true, true)).toBe('local');
	});

	it('uses cloud for Balanced when local execution cannot satisfy the turn', () => {
		expect(chooseExecution('balanced', false, true)).toBe('cloud');
		expect(chooseExecution('balanced', true, true, true)).toBe('cloud');
	});

	it('keeps Quality cloud-first and falls back offline', () => {
		expect(chooseExecution('quality', true, true)).toBe('cloud');
		expect(chooseExecution('quality', true, false)).toBe('local');
	});
});
