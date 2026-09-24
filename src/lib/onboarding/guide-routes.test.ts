import { describe, expect, it } from 'vitest';
import { guideTargetRoute, isGuideTargetOnRoute } from '#lib/onboarding/guide-routes.js';
import { GUIDED_START_STEPS } from '#lib/onboarding/guided-start-steps.js';

describe('guide target routes', () => {
	it('teaches both Home targets on Home, and the chat target on /chat', () => {
		expect(guideTargetRoute('composer')).toBe('/home');
		expect(guideTargetRoute('sync')).toBe('/home');
		expect(guideTargetRoute('chat')).toBe('/chat');
	});

	it('knows a route for every target a step actually uses', () => {
		// A fourth target added to the contract without a route here would
		// otherwise silently produce a spotlight that is never shown anywhere.
		for (const step of GUIDED_START_STEPS) {
			expect(guideTargetRoute(step.target), step.id).toBeTruthy();
		}
	});

	it('matches the page that teaches the step', () => {
		expect(isGuideTargetOnRoute('composer', '/home')).toBe(true);
		expect(isGuideTargetOnRoute('sync', '/home')).toBe(true);
		expect(isGuideTargetOnRoute('chat', '/chat')).toBe(true);
	});

	it('follows a step into its sub-routes', () => {
		// Sending the first message creates a conversation and the URL becomes
		// /chat/<id> underneath the user. The step is still being taught.
		expect(isGuideTargetOnRoute('chat', '/chat/9a7f')).toBe(true);
	});

	it('is absent on every other page', () => {
		for (const pathname of ['/settings/setup', '/dashboard', '/today', '/memories', '/']) {
			expect(isGuideTargetOnRoute('composer', pathname), pathname).toBe(false);
			expect(isGuideTargetOnRoute('chat', pathname), pathname).toBe(false);
		}
	});

	it('does not confuse the two pages with each other', () => {
		expect(isGuideTargetOnRoute('chat', '/home')).toBe(false);
		expect(isGuideTargetOnRoute('composer', '/chat')).toBe(false);
	});

	it('is not fooled by a prefix that only looks like the route', () => {
		expect(isGuideTargetOnRoute('composer', '/homework')).toBe(false);
		expect(isGuideTargetOnRoute('chat', '/chatter')).toBe(false);
	});

	it('tolerates a trailing slash', () => {
		expect(isGuideTargetOnRoute('composer', '/home/')).toBe(true);
	});
});
