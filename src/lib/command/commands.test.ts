import { describe, expect, it } from 'vitest';
import { allCommands, filterCommands, score, subsequenceMatch, type Command } from './commands';

function command(label: string, group = 'Work', keywords?: string[]): Command {
	// `href` is a real route union; these fixtures only exercise matching and
	// ordering, so any valid route will do.
	return { id: label, label, group, href: 'chat', keywords };
}

describe('subsequenceMatch', () => {
	// The reason this is not `includes()`: a palette is expected to find
	// "Workspace" from "wsp".
	it('matches characters in order, not contiguously', () => {
		expect(subsequenceMatch('Workspace', 'wsp')).toBe(true);
		expect(subsequenceMatch('Chat preferences', 'chp')).toBe(true);
		expect(subsequenceMatch('Analytics', 'aytc')).toBe(true);
	});

	it('rejects characters that are out of order or absent', () => {
		expect(subsequenceMatch('Workspace', 'psw')).toBe(false);
		expect(subsequenceMatch('Workspace', 'wz')).toBe(false);
	});

	it('ignores case and spaces in the query', () => {
		expect(subsequenceMatch('Chat preferences', 'CHAT PREF')).toBe(true);
		expect(subsequenceMatch('Chat preferences', '  chatpref  ')).toBe(true);
	});

	it('an empty query matches everything, so the palette opens full', () => {
		expect(subsequenceMatch('anything', '')).toBe(true);
		expect(subsequenceMatch('anything', '   ')).toBe(true);
	});
});

describe('score', () => {
	// Typing "chat" must offer Chat above Chat preferences. Getting this
	// backwards makes the palette feel broken even though it "matched".
	it('prefers exact, then prefix, then word boundary, then scattered', () => {
		expect(score(command('Chat'), 'chat')).toBeLessThan(score(command('Chat preferences'), 'chat'));
		expect(score(command('Chat preferences'), 'chat')).toBeLessThan(
			score(command('Rechat'), 'chat')
		);
	});

	it('is flat when there is no query', () => {
		expect(score(command('Anything'), '')).toBe(0);
	});
});

describe('filterCommands', () => {
	const commands = [
		command('Chat'),
		command('Chat preferences', 'Settings · Assistant'),
		command('Workspace'),
		command('Analytics', 'Intelligence')
	];

	it('puts the obvious answer first', () => {
		expect(filterCommands(commands, 'chat').map((c) => c.label)).toEqual([
			'Chat',
			'Chat preferences'
		]);
	});

	it('finds a destination from a scattered abbreviation', () => {
		expect(filterCommands(commands, 'wsp').map((c) => c.label)).toEqual(['Workspace']);
	});

	it('matches on the group as well as the label', () => {
		expect(filterCommands(commands, 'intelligence').map((c) => c.label)).toEqual(['Analytics']);
	});

	it('matches on keywords that are never displayed', () => {
		const withKeyword = [command('Appearance', 'Settings', ['settings', 'theme'])];
		expect(filterCommands(withKeyword, 'theme')).toHaveLength(1);
	});

	it('returns everything for an empty query', () => {
		expect(filterCommands(commands, '')).toHaveLength(commands.length);
	});

	// Ties broken alphabetically so the list does not reshuffle between
	// keystrokes, which would make the arrow keys unusable.
	it('orders ties deterministically', () => {
		const ties = [command('Beta'), command('Alpha')];
		expect(filterCommands(ties, 'a').map((c) => c.label)).toEqual(['Alpha', 'Beta']);
	});

	it('returns nothing when nothing matches', () => {
		expect(filterCommands(commands, 'zzzz')).toHaveLength(0);
	});
});

describe('allCommands', () => {
	const allOn = () => true;

	// Built from the navigation and settings tables rather than a hand-written
	// list, so a new route cannot silently go missing from the palette.
	it('includes both navigation destinations and settings sections', () => {
		const commands = allCommands(allOn);
		expect(commands.length).toBeGreaterThan(20);
		expect(commands.some((c) => c.href === 'chat')).toBe(true);
		expect(commands.some((c) => c.href.startsWith('settings/'))).toBe(true);
	});

	it('gives every command a unique id', () => {
		const ids = allCommands(allOn).map((c) => c.id);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('reaches every settings section by typing "settings"', () => {
		const settings = filterCommands(allCommands(allOn), 'settings').filter((c) =>
			c.href.startsWith('settings/')
		);
		expect(settings.length).toBeGreaterThan(5);
	});

	it('leaves out the install section inside the installed app', () => {
		expect(allCommands(allOn).some((c) => c.href === 'settings/install')).toBe(true);
		expect(allCommands(allOn, true).some((c) => c.href === 'settings/install')).toBe(false);
	});

	it('leaves out an entry whose server switch is off', () => {
		expect(allCommands(allOn).some((c) => c.href === 'community')).toBe(true);
		expect(allCommands(() => false).some((c) => c.href === 'community')).toBe(false);
	});
});
