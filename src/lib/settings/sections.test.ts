import { describe, expect, it } from 'vitest';
import { currentSettingsSection, visibleSettingsGroups } from './sections';

const hrefs = (runningInstalled: boolean) =>
	visibleSettingsGroups(runningInstalled).flatMap((g) => g.items.map((i) => i.href));

describe('visibleSettingsGroups', () => {
	it('offers the install section in a browser tab', () => {
		expect(hrefs(false)).toContain('settings/install');
	});

	it('leaves out parked sections and empty groups, but still names the page', () => {
		for (const href of [
			'settings/chat',
			'settings/data-access',
			'settings/self-improvement',
			'settings/server'
		]) {
			expect(hrefs(false)).not.toContain(href);
			expect(currentSettingsSection(`/${href}`)?.href).toBe(href);
		}
		expect(visibleSettingsGroups(false).map((g) => g.group)).not.toContain('Data');
	});

	it('leaves out what cannot work in production', () => {
		for (const href of ['router', 'settings/plugins', 'settings/gateways', 'settings/hermes']) {
			expect(hrefs(false)).not.toContain(href);
		}
	});

	it('drops only the install section inside the installed app', () => {
		expect(hrefs(true)).toEqual(hrefs(false).filter((href) => href !== 'settings/install'));
		expect(visibleSettingsGroups(true).every((g) => g.items.length > 0)).toBe(true);
	});
});
