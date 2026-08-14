import { describe, expect, it } from 'vitest';
import { setupPrompt } from './setup-prompts';

describe('setupPrompt', () => {
	it('includes Claude Code steps for the claude preset', () => {
		const prompt = setupPrompt('claude');
		expect(prompt).toContain('Claude Code');
		expect(prompt).toContain('Hermes is the backend');
	});

	it('wraps a custom anything request', () => {
		const prompt = setupPrompt('anything', 'Install Higgsfield for image generation.');
		expect(prompt).toContain('Install Higgsfield for image generation.');
		expect(prompt).toContain('Confirm when it is ready');
	});
});
