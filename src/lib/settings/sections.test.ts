import { describe, expect, it } from 'vitest';
import { settingsGroups, visibleSettingsGroups } from './sections';

const hrefs = (runningInstalled: boolean) =>
	visibleSettingsGroups(runningInstalled).flatMap((g) => g.items.map((i) => i.href));

describe('visibleSettingsGroups', () => {
	it('shows everything in a browser tab', () => {
		expect(visibleSettingsGroups(false)).toEqual(settingsGroups);
		expect(hrefs(false)).toContain('settings/install');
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
