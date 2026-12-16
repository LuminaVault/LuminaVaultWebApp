/**
 * What the command palette can do, and how typing narrows it.
 *
 * The list is built from the navigation and settings tables rather than
 * hand-written. Those are already the single source of truth for what this app
 * contains, and a palette with its own copy would drift the moment someone
 * adds a route — silently, because nothing would fail.
 *
 * Matching is a subsequence match, not a substring one: "wsp" should find
 * "Workspace" and "chp" should find "Chat preferences". That is what people
 * expect from a palette, and it is why this is not just `includes()`.
 */
import type { Component } from 'svelte';
import type { Path } from '$app/types';
import { visibleNavGroups, type NavFeature } from '#lib/navigation/sections.js';
import { isOffsite, visibleSettingsGroups } from '#lib/settings/sections.js';

export interface Command {
	/** Stable across renders, so keyed lists do not thrash while filtering. */
	id: string;
	label: string;
	/** Where it sits, shown as a dim prefix so two "Chat" entries are telling
	 *  apart at a glance. */
	group: string;
	/** A real route of this app, not a free string — same reasoning as
	 *  `NavItem.href`: deleting a route breaks this at compile time instead of
	 *  shipping a palette entry that 404s. */
	href: Path;
	icon?: Component;
	/** Extra words that should match but are not worth showing. */
	keywords?: string[];
}

/**
 * Every destination this app has, from the two tables that already list them.
 * `isOn` is the same server switch the sidebar reads, so an entry the server
 * has turned off (the Community board) is not offered as a dead link here either.
 * `runningInstalled` drops the settings the installed desktop app has no use for.
 */
export function allCommands(
	isOn: (feature: NavFeature) => boolean,
	runningInstalled = false
): Command[] {
	const fromNav: Command[] = visibleNavGroups(isOn).flatMap((group) =>
		group.items.map((item) => ({
			id: `nav:${item.href}`,
			label: item.label,
			group: group.group,
			href: item.href,
			icon: item.icon
		}))
	);

	const fromSettings: Command[] = visibleSettingsGroups(runningInstalled).flatMap((group) =>
		// Off-site items (the Help group's Discord and mailto) are not routes of
		// this app, and the palette navigates with `goto()`, so they stay out.
		group.items.flatMap((item) =>
			isOffsite(item.href)
				? []
				: [
						{
							id: `settings:${item.href}`,
							// Settings sections carry `title`, not `label` — the two tables
							// name this field differently, and the palette reads both.
							label: item.title,
							group: `Settings · ${group.group}`,
							href: item.href,
							// The description is worth matching but not worth showing: it is a
							// sentence, and a palette row is a name. "settings" is here so
							// typing the word reaches all of them, since no title contains it.
							keywords: ['settings', item.description]
						}
					]
		)
	);

	return [...fromNav, ...fromSettings];
}

/**
 * True when every character of `query` appears in `text`, in order.
 *
 * Case-insensitive, and spaces in the query are ignored so "chat pref" behaves
 * like "chatpref".
 */
export function subsequenceMatch(text: string, query: string): boolean {
	const haystack = text.toLowerCase();
	const needle = query.toLowerCase().replace(/\s+/g, '');
	if (!needle) return true;

	let index = 0;
	for (const character of needle) {
		index = haystack.indexOf(character, index);
		if (index === -1) return false;
		index += 1;
	}
	return true;
}

/**
 * Ranks a match so the obvious answer is first.
 *
 * Lower is better. An exact label beats a prefix, a prefix beats a word
 * boundary, and a scattered subsequence comes last — otherwise typing "chat"
 * offers "Chat preferences" above "Chat", which is never what was meant.
 */
export function score(command: Command, query: string): number {
	const label = command.label.toLowerCase();
	const needle = query.toLowerCase().trim();
	if (!needle) return 0;

	if (label === needle) return 0;
	if (label.startsWith(needle)) return 1;
	if (label.includes(` ${needle}`)) return 2;
	if (label.includes(needle)) return 3;
	return 4;
}

/** The commands matching `query`, best first, ties broken alphabetically so
 *  the order never wobbles between keystrokes. */
export function filterCommands(commands: readonly Command[], query: string): Command[] {
	const needle = query.trim();
	const matched = commands.filter((command) => {
		const haystack = [command.label, command.group, ...(command.keywords ?? [])].join(' ');
		return subsequenceMatch(haystack, needle);
	});

	return matched.sort((a, b) => {
		const byScore = score(a, needle) - score(b, needle);
		if (byScore !== 0) return byScore;
		return a.label.localeCompare(b.label);
	});
}
