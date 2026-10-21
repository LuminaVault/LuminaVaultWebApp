import { describe, expect, it } from 'vitest';
import { LEARNED_PARAM } from '#lib/learned/learned.js';
import {
	appDeepLinkToRoute,
	BRIEF_PATH,
	isAppDeepLink,
	MEETING_PARAM,
	meetingBriefPath
} from './deep-links';

describe('appDeepLinkToRoute', () => {
	it('maps the brief to the brief tab', () => {
		expect(BRIEF_PATH).toBe('/today/brief');
		expect(appDeepLinkToRoute('luminavault://brief')).toBe('/today/brief');
		expect(appDeepLinkToRoute('luminavault://brief/')).toBe('/today/brief');
		expect(appDeepLinkToRoute('LuminaVault://Brief')).toBe('/today/brief');
		expect(appDeepLinkToRoute(' luminavault://brief?from=push ')).toBe('/today/brief');
	});

	it('maps learned to the digest deep link on /today', () => {
		expect(appDeepLinkToRoute('luminavault://learned')).toBe(`/today?${LEARNED_PARAM}=1`);
	});

	it('maps a memory to its detail pane, keeping the id safe in the query', () => {
		expect(appDeepLinkToRoute('luminavault://memory/0b7c-41')).toBe('/memories?memory=0b7c-41');
		expect(appDeepLinkToRoute('luminavault://memory/a%20b')).toBe('/memories?memory=a%20b');
		expect(appDeepLinkToRoute('luminavault://memory/a&b=c')).toBe('/memories?memory=a%26b%3Dc');
	});

	it('maps a meeting to its brief on /today, keeping the id safe in the query', () => {
		expect(MEETING_PARAM).toBe('meeting');
		expect(meetingBriefPath('ev-1')).toBe('/today?meeting=ev-1');
		expect(appDeepLinkToRoute('luminavault://meeting/7f1c2a9e-0b6d-4c1e-9a3b-2d8e5f6a7b8c')).toBe(
			'/today?meeting=7f1c2a9e-0b6d-4c1e-9a3b-2d8e5f6a7b8c'
		);
		expect(appDeepLinkToRoute('LuminaVault://Meeting/ev-1?from=push')).toBe('/today?meeting=ev-1');
		expect(appDeepLinkToRoute('luminavault://meeting/a%20b')).toBe('/today?meeting=a%20b');
		expect(appDeepLinkToRoute('luminavault://meeting/a&b=c')).toBe('/today?meeting=a%26b%3Dc');
		expect(appDeepLinkToRoute('luminavault://meeting')).toBeNull();
		expect(appDeepLinkToRoute('luminavault://meeting/a/b')).toBeNull();
		expect(appDeepLinkToRoute('luminavault://meeting/%E0%A4%A')).toBeNull();
	});

	it('has no route for unknown or malformed app links', () => {
		expect(appDeepLinkToRoute('luminavault://meetings/ev-1')).toBeNull();
		expect(appDeepLinkToRoute('luminavault://memory')).toBeNull();
		expect(appDeepLinkToRoute('luminavault://memory/a/b')).toBeNull();
		expect(appDeepLinkToRoute('luminavault://memory/%E0%A4%A')).toBeNull();
		expect(appDeepLinkToRoute('luminavault://brief/extra')).toBeNull();
		expect(appDeepLinkToRoute('luminavault://')).toBeNull();
	});

	it('ignores links that are not app links', () => {
		expect(appDeepLinkToRoute('https://example.com/brief')).toBeNull();
		expect(appDeepLinkToRoute('/today/brief')).toBeNull();
		expect(isAppDeepLink('https://example.com')).toBe(false);
		expect(isAppDeepLink('luminavault://anything')).toBe(true);
		expect(isAppDeepLink('LUMINAVAULT:brief')).toBe(true);
	});
});
