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
import Bookmark from '@lucide/svelte/icons/bookmark';
import Brain from '@lucide/svelte/icons/brain';
import CalendarDays from '@lucide/svelte/icons/calendar-days';
import ChartLine from '@lucide/svelte/icons/chart-line';
import House from '@lucide/svelte/icons/house';
import Import from '@lucide/svelte/icons/import';
import LayoutGrid from '@lucide/svelte/icons/layout-grid';
import Lightbulb from '@lucide/svelte/icons/lightbulb';
import ListChecks from '@lucide/svelte/icons/list-checks';
import MessageSquare from '@lucide/svelte/icons/message-square';
import Route from '@lucide/svelte/icons/route';
import Settings from '@lucide/svelte/icons/settings';
import Sparkles from '@lucide/svelte/icons/sparkles';
import Store from '@lucide/svelte/icons/store';
import Users from '@lucide/svelte/icons/users';
import Vault from '@lucide/svelte/icons/vault';
import Workflow from '@lucide/svelte/icons/workflow';

export interface NavItem {
	href: string;
	label: string;
	icon: Component;
}

export interface NavGroup {
	group: string;
	items: NavItem[];
}

export const navGroups: NavGroup[] = [
	{
		group: 'Daily',
		items: [
			{ href: '/home', label: 'Home', icon: House },
			{ href: '/today', label: 'Today', icon: CalendarDays },
			{ href: '/insights', label: 'Insights', icon: Lightbulb }
		]
	},
	{
		group: 'Knowledge',
		items: [
			{ href: '/brain', label: 'Brain', icon: Brain },
			{ href: '/memories', label: 'Memories', icon: Bookmark },
			{ href: '/spaces', label: 'Spaces', icon: LayoutGrid },
			{ href: '/vault', label: 'Vault', icon: Vault },
			{ href: '/import', label: 'Import', icon: Import }
		]
	},
	{
		group: 'Work',
		items: [
			{ href: '/chat', label: 'Chat', icon: MessageSquare },
			{ href: '/studio', label: 'Studio', icon: Workflow },
			{ href: '/tasks', label: 'Tasks', icon: ListChecks },
			{ href: '/skills', label: 'Skills', icon: Sparkles }
		]
	},
	{
		group: 'Intelligence',
		items: [
			{ href: '/analytics', label: 'Analytics', icon: ChartLine },
			{ href: '/router', label: 'Router', icon: Route }
		]
	},
	{
		group: 'Workspace',
		items: [
			{ href: '/teams', label: 'Teams', icon: Users },
			{ href: '/marketplace', label: 'Marketplace', icon: Store },
			{ href: '/settings', label: 'Settings', icon: Settings }
		]
	}
];

/**
 * True when `href` is the destination the given pathname belongs to.
 *
 * Prefix matching means `/settings/hermes` lights up Settings, but it also
 * means the longest match has to win: `/today/health` must not light up both
 * Today and Home. Every nav href is a distinct first segment, so comparing the
 * segment is both sufficient and unambiguous.
 */
export function navIsActive(href: string, pathname: string): boolean {
	return pathname === href || pathname.startsWith(`${href}/`);
}
