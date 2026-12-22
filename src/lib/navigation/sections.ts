// Single source of truth for the application navigation.
//
// There used to be three lists that each knew about a different subset of the
// app — the sidebar (11 entries), the mobile dock (5) and a "command deck" on
// Home (6) — and 11 of 22 routes appeared in none of them. Both surviving
// surfaces now render from this file, so a route is either here or it is
// deliberately unlisted.
//
// Grouping is by what the user is doing, not by how the app is built: Daily is
// the recurring check-in, Knowledge is everything the vault holds, Work is
// where you act, Intelligence is how the system routes and reports on itself,
// and Workspace is the account.

import type { Component } from 'svelte';
import type { Path } from '$app/types';
import { SHIPPED } from '#lib/shipped-features.js';
import Bookmark from '@lucide/svelte/icons/bookmark';
import Bot from '@lucide/svelte/icons/bot';
import Brain from '@lucide/svelte/icons/brain';
import GitBranch from '@lucide/svelte/icons/git-branch';
import CalendarDays from '@lucide/svelte/icons/calendar-days';
import ChartLine from '@lucide/svelte/icons/chart-line';
import Gauge from '@lucide/svelte/icons/gauge';
import House from '@lucide/svelte/icons/house';
import ImageIcon from '@lucide/svelte/icons/image';
import Images from '@lucide/svelte/icons/images';
import Import from '@lucide/svelte/icons/import';
import LayoutGrid from '@lucide/svelte/icons/layout-grid';
import Lightbulb from '@lucide/svelte/icons/lightbulb';
import MessagesSquare from '@lucide/svelte/icons/messages-square';
import ListChecks from '@lucide/svelte/icons/list-checks';
import MessageSquare from '@lucide/svelte/icons/message-square';
import NotebookPen from '@lucide/svelte/icons/notebook-pen';
import PartyPopper from '@lucide/svelte/icons/party-popper';
import Route from '@lucide/svelte/icons/route';
import Settings from '@lucide/svelte/icons/settings';
import Sparkles from '@lucide/svelte/icons/sparkles';
import Telescope from '@lucide/svelte/icons/telescope';
import Store from '@lucide/svelte/icons/store';
import Users from '@lucide/svelte/icons/users';
import Vault from '@lucide/svelte/icons/vault';
import Timer from '@lucide/svelte/icons/timer';
import Workflow from '@lucide/svelte/icons/workflow';

export interface NavItem {
	/**
	 * A route of this app, not a free string. `Pathname` is generated from the
	 * route tree, so deleting or renaming a route breaks this file at compile
	 * time instead of shipping a nav entry that 404s. The rendering surface
	 * passes it through `resolve()` — that has to happen at render time rather
	 * than here, because during SSR `resolve()` is request-scoped.
	 */
	href: Path;
	label: string;
	icon: Component;
	/**
	 * A server-side switch the entry depends on. The surfaces render
	 * `visibleNavGroups()`, which drops the entry until the switch reads on —
	 * so a board the server has turned off never shows a dead link.
	 */
	requires?: NavFeature;
	/**
	 * False for a page that cannot work in production yet (`SHIPPED`). No
	 * surface links to it, but the route and its name in the shell stay.
	 */
	shipped?: boolean;
	/**
	 * True for a page that works but is not about notes or tasks. The app is
	 * meant to replace a notes app, and twenty entries hid that, so these are
	 * reachable by URL only. Not `shipped: false`, which means "cannot work".
	 */
	parked?: boolean;
}

/** `community`: the server's board switch. `teams`: the user is in a team. */
export type NavFeature = 'community' | 'teams';

export interface NavGroup {
	group: string;
	items: NavItem[];
}

export const navGroups: NavGroup[] = [
	{
		group: 'Daily',
		items: [
			{ href: 'home', label: 'Home', icon: House },
			{ href: 'dashboard', label: 'Dashboard', icon: Gauge, parked: true },
			{ href: 'today', label: 'Today', icon: CalendarDays },
			{ href: 'insights', label: 'Insights', icon: Lightbulb, parked: true },
			{ href: 'reflect', label: 'Reflect', icon: Telescope, parked: true },
			{ href: 'recap', label: 'Recap', icon: PartyPopper, parked: true },
			{ href: 'community', label: 'Community', icon: MessagesSquare, requires: 'community' }
		]
	},
	{
		group: 'Knowledge',
		items: [
			{ href: 'vault', label: 'Vault', icon: Vault },
			{ href: 'brain', label: 'Brain', icon: Brain },
			{ href: 'memories', label: 'Memories', icon: Bookmark },
			{
				href: 'visual-search',
				label: 'Visual search',
				icon: ImageIcon,
				shipped: SHIPPED.visualSearch
			},
			{ href: 'artifacts', label: 'Artifacts', icon: Images, shipped: SHIPPED.hermesAgents },
			{ href: 'spaces', label: 'Spaces', icon: LayoutGrid },
			{ href: 'import', label: 'Import', icon: Import }
		]
	},
	{
		group: 'Work',
		items: [
			{ href: 'chat', label: 'Chat', icon: MessageSquare },
			{ href: 'agents', label: 'Agents', icon: Bot, shipped: SHIPPED.hermesAgents },
			{ href: 'memos', label: 'Notebook', icon: NotebookPen },
			{ href: 'studio', label: 'Studio', icon: Workflow, parked: true },
			{ href: 'jobs', label: 'Jobs', icon: Timer, shipped: SHIPPED.hermesAgents },
			{ href: 'tasks', label: 'Tasks', icon: ListChecks },
			{ href: 'skills', label: 'Skills', icon: Sparkles, parked: true },
			{ href: 'workspace', label: 'Code', icon: GitBranch, shipped: SHIPPED.hermesAgents }
		]
	},
	{
		group: 'Intelligence',
		items: [
			{ href: 'analytics', label: 'Analytics', icon: ChartLine, parked: true },
			{ href: 'router', label: 'Router', icon: Route, shipped: SHIPPED.modelRouter }
		]
	},
	{
		group: 'Workspace',
		items: [
			{ href: 'teams', label: 'Teams', icon: Users, requires: 'teams' },
			{ href: 'marketplace', label: 'Marketplace', icon: Store, parked: true },
			{ href: 'settings', label: 'Settings', icon: Settings }
		]
	}
];

/** `navGroups` without what is unshipped, parked or switched off. Empty groups are dropped. */
export function visibleNavGroups(isOn: (feature: NavFeature) => boolean): NavGroup[] {
	return navGroups
		.map((group) => ({
			...group,
			items: group.items.filter(
				(item) => item.shipped !== false && !item.parked && (!item.requires || isOn(item.requires))
			)
		}))
		.filter((group) => group.items.length > 0);
}

/**
 * True when `href` is the destination the given pathname belongs to.
 *
 * Prefix matching means `/settings/hermes` lights up Settings, but it also
 * means the longest match has to win: `/today/health` must not light up both
 * Today and Home. Every nav href is a distinct first segment, so comparing the
 * segment is both sufficient and unambiguous.
 */
export function navIsActive(href: Path, pathname: string): boolean {
	// `Path` has no leading slash (SvelteKit 3); `pathname` does.
	const route = `/${href}`;
	return pathname === route || pathname.startsWith(`${route}/`);
}

/**
 * Names a route for the shell header: the group it belongs to, and what it is
 * called. Longest matching href wins, so `/today/health` resolves to Today
 * rather than to whichever group happened to be listed first.
 *
 * Detail routes whose name is data — a space, a workflow run, a plugin —
 * override the title through `setPageTitle`; this only has to get the section
 * right for them.
 */
export function routeChrome(pathname: string): { eyebrow: string; title: string } {
	let best: { eyebrow: string; title: string; length: number } | null = null;
	for (const { group, items } of navGroups) {
		for (const item of items) {
			if (!navIsActive(item.href, pathname)) continue;
			if (!best || item.href.length > best.length) {
				best = { eyebrow: group, title: item.label, length: item.href.length };
			}
		}
	}
	if (best) return { eyebrow: best.eyebrow, title: best.title };

	// Routes that are reachable but deliberately not in the nav — an invitation
	// link, the auth-adjacent pages — still get a sensible name.
	const segment = pathname.split('/').find(Boolean) ?? 'app';
	return {
		eyebrow: 'LuminaVault',
		title: segment.charAt(0).toUpperCase() + segment.slice(1)
	};
}
