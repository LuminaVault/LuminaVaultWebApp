import { describe, expect, it } from 'vitest';
import { navGroups, routeTitle, visibleNavGroups } from './sections.js';

const hrefs = (groups: ReturnType<typeof visibleNavGroups>) =>
	groups.flatMap((group) => group.items.map((item) => item.href));

describe('visibleNavGroups', () => {
	it('hides Community until the server says the board is on', () => {
		expect(hrefs(visibleNavGroups(() => false))).not.toContain('community');
		expect(hrefs(visibleNavGroups(() => true))).toContain('community');
	});

	it('lists Community under Daily and leaves ungated entries alone', () => {
		const daily = visibleNavGroups(() => true).find((group) => group.group === 'Daily');
		expect(daily?.items.map((item) => item.href)).toContain('community');
		const ungated = navGroups
			.flatMap((group) => group.items)
			.filter((item) => !item.requires && item.shipped !== false && !item.parked);
		expect(hrefs(visibleNavGroups(() => false))).toEqual(ungated.map((item) => item.href));
	});

	it('links to nothing that cannot work in production, but still names it', () => {
		const shown = hrefs(visibleNavGroups(() => true));
		for (const href of ['agents', 'jobs', 'artifacts', 'workspace', 'visual-search', 'router']) {
			expect(shown).not.toContain(href);
		}
		expect(routeTitle('/agents')).toBe('Agents');
	});

	it('keeps the nav to notes and tasks, and still names a parked page', () => {
		expect(hrefs(visibleNavGroups(() => false))).toEqual([
			'home',
			'today',
			'vault',
			'brain',
			'memories',
			'spaces',
			'import',
			'chat',
			'memos',
			'tasks',
			'settings'
		]);
		expect(routeTitle('/dashboard')).toBe('Dashboard');
		expect(routeTitle('/studio/runs/1')).toBe('Studio');
	});

	it('shows Teams only to someone who is in a team', () => {
		expect(hrefs(visibleNavGroups((feature) => feature === 'teams'))).toContain('teams');
		expect(hrefs(visibleNavGroups(() => false))).not.toContain('teams');
	});

	it('names the thread and admin routes Community', () => {
		expect(routeTitle('/community/abc')).toBe('Community');
	});
});
