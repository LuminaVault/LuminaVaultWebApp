import { describe, expect, it } from 'vitest';
import { chooseExecution, localChatToken } from './hybrid-execution';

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

	it('honors explicit fallback controls and local context limits', () => {
		expect(chooseExecution('quality', true, false, false, true, false)).toBe('unavailable');
		expect(chooseExecution('balanced', false, true, false, true, true, false)).toBe('unavailable');
		expect(chooseExecution('private', true, false, false, false)).toBe('unavailable');
	});

	it('parses Ollama and OpenAI-compatible streaming tokens', () => {
		expect(localChatToken('{"message":{"content":"hello"}}', true)).toBe('hello');
		expect(localChatToken('data: {"choices":[{"delta":{"content":"world"}}]}', false)).toBe(
			'world'
		);
		expect(localChatToken('data: [DONE]', false)).toBe('');
	});

	it('surfaces local model stream errors', () => {
		expect(() => localChatToken('{"error":"model not found"}', true)).toThrow('model not found');
	});
});
