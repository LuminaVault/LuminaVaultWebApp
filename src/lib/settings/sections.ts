// Single source of truth for the settings index.
//
// There were two hand-maintained lists — one in `settings/+layout.svelte` for
// the sidebar, one in `settings/+page.svelte` for the overview — and they had
// drifted apart. Four shipped sub-routes appeared in neither, so `data-access`,
// `notifications`, `plugins` and `soul` were unreachable from anywhere in the
// product. Both surfaces render from this file now.

import type { Path } from '$app/types';
import { SOCIAL } from '#lib/brand/copy.js';
import { LEGAL } from '#lib/brand/legal.js';
import { SHIPPED } from '#lib/shipped-features.js';
import { telemetry } from '#lib/telemetry/posthog.js';

/** An address on another origin. Opened as-is, never through `resolve()`. */
export type OffsiteHref = `https://${string}` | `mailto:${string}`;

export interface SettingsSection {
	/**
	 * A route of this app — see the note on `NavItem.href` — or, for the Help
	 * group only, an off-site address (see `isOffsite`).
	 */
	href: Path | OffsiteHref;
	title: string;
	description: string;
	/**
	 * True when the destination lives outside /settings. The overview lists it
	 * because it belongs to the same mental group; the sidebar marks it so the
	 * jump out of settings is not a surprise.
	 */
	external?: boolean;
	/** True for a section with nothing to say inside the installed desktop app. */
	browserOnly?: boolean;
	/** Works, but reachable by URL only. Same meaning as `NavItem.parked`. */
	parked?: boolean;
	/** Runs on click, before the browser follows the link. */
	onclick?: () => void;
}

export interface SettingsGroup {
	group: string;
	items: SettingsSection[];
}

export const settingsGroups: SettingsGroup[] = [
	{
		group: 'Personal',
		items: [
			{
				href: 'settings/appearance',
				title: 'Appearance',
				description: 'Light or dark, for this browser.'
			},
			{
				href: 'settings/chat',
				title: 'Chat',
				description: 'How conversations behave.',
				// Its one setting, "Auto-expand thinking", does nothing on web.
				parked: true
			},
			{
				href: 'settings/soul',
				title: 'Personality',
				description: 'Describe how Lumina should think, write, and respond to you.'
			},
			{
				href: 'settings/notifications',
				title: 'Notifications',
				description: 'Choose which notifications Lumina sends to your devices.'
			},
			{
				href: 'settings/routines',
				title: 'Routines',
				description: 'Quiet, paused-by-default check-ins: Morning brief and Weekly review.'
			}
		]
	},
	{
		group: 'Intelligence',
		items: [
			{
				href: 'settings/intelligence',
				title: 'Intelligence',
				description: 'Use the managed brain, or bring your own keys and models.'
			},
			{
				href: 'settings/self-improvement',
				title: 'Self-improvement',
				description: 'Let Lumina refine its own memory and personality, with your approval.',
				parked: true
			},
			...(SHIPPED.modelRouter
				? [
						{
							href: 'router',
							title: 'Cerberus router',
							description: 'Routing profiles, task rules, budgets, and how each model performs.',
							external: true
						} satisfies SettingsSection
					]
				: [])
		]
	},
	{
		group: 'Connections',
		items: [
			{
				href: 'settings/connections',
				title: 'Connections',
				description: 'Live status for every provider, account, and server.'
			},
			...(SHIPPED.bringYourOwnHermes
				? [
						{
							href: 'settings/hermes',
							title: 'Hermes server',
							description: 'Connect your own Hermes, or stay on the managed one.'
						} satisfies SettingsSection
					]
				: []),
			{
				href: 'settings/agent-connections',
				title: 'Connect your AI assistant',
				description: 'Search your vault from Claude, Muse or any MCP assistant.'
			},
			...(SHIPPED.messagingGateways
				? [
						{
							href: 'settings/gateways',
							title: 'Messaging gateways',
							description: 'Telegram, Discord, Slack, WhatsApp, and more.'
						} satisfies SettingsSection
					]
				: []),
			{
				href: 'settings/server',
				title: 'Server connection',
				description: 'Point the app at a different LuminaVault server and test it first.',
				parked: true
			}
		]
	},
	{
		group: 'Data',
		items: [
			{
				href: 'settings/data-access',
				title: 'Data access',
				description: 'Choose what Lumina can read: Health, Calendar, Reminders, Photos, and Files.',
				parked: true
			},
			...(SHIPPED.plugins
				? [
						{
							href: 'settings/plugins',
							title: 'Plugins',
							description: 'Browse the catalog and manage what you have installed.'
						} satisfies SettingsSection
					]
				: [])
		]
	},
	{
		group: 'Account',
		items: [
			{
				href: 'settings/billing',
				title: 'Plan',
				description: 'What your account is on, and where to change it.'
			},
			{
				href: 'settings/account',
				title: 'Account',
				description: 'Your sign-in details, a full export, and deleting everything.'
			}
		]
	},
	{
		group: 'Tools',
		items: [
			{
				href: 'settings/install',
				title: 'Install on your computer',
				description: 'LuminaVault in its own window, with a Dock or taskbar icon.',
				browserOnly: true
			},
			{
				href: 'settings/setup',
				title: SHIPPED.hermesAgents ? 'Setup with Lumina' : 'Take the tour',
				description: SHIPPED.hermesAgents
					? 'Ask the agent to connect Claude, Codex, Hermes, or anything else.'
					: 'Replay the three-step tour on Home.'
			},
			{
				href: 'settings/diagnostics',
				title: 'Diagnostics',
				description: 'Test every connection and review what recently went wrong.'
			}
		]
	},
	{
		group: 'Help',
		items: [
			{
				href: SOCIAL.discord,
				title: 'Join us on Discord',
				description: 'Ask questions, share ideas, and meet other LuminaVault users.',
				external: true,
				onclick: () => telemetry.capture('discord_link_clicked', { surface: 'settings' })
			},
			{
				href: `mailto:${LEGAL.supportEmail}`,
				title: 'Email support',
				description: 'For anything about your account, privately.',
				external: true
			}
		]
	}
];

/**
 * The groups to show: all of them, less what is parked and what the installed
 * app has no use for. Empty groups are dropped.
 */
export function visibleSettingsGroups(runningInstalled: boolean): SettingsGroup[] {
	return settingsGroups
		.map(({ group, items }) => ({
			group,
			items: items.filter((item) => !item.parked && !(runningInstalled && item.browserOnly))
		}))
		.filter(({ items }) => items.length > 0);
}

/** True for an address on another origin, which renderers must not `resolve()`. */
export function isOffsite(href: SettingsSection['href']): href is OffsiteHref {
	return href.startsWith('https://') || href.startsWith('mailto:');
}

/**
 * Link attributes for an off-site address: a new tab for a web page, nothing
 * for a mailto, which hands off to the mail app without leaving a blank tab.
 */
export function offsiteTarget(href: OffsiteHref): { target?: '_blank'; rel?: string } {
	return href.startsWith('https://') ? { target: '_blank', rel: 'noopener noreferrer' } : {};
}

/** Flat list, in group order. */
export const settingsSections: SettingsSection[] = settingsGroups.flatMap((g) => g.items);

export function settingsIsActive(href: string, pathname: string): boolean {
	// Section hrefs are `Path`s, which have no leading slash (SvelteKit 3).
	const route = `/${href}`;
	return pathname === route || pathname.startsWith(`${route}/`);
}

/** The section a pathname belongs to, for the mobile picker's current label. */
export function currentSettingsSection(pathname: string): SettingsSection | undefined {
	return settingsSections.find((s) => !s.external && settingsIsActive(s.href, pathname));
}
