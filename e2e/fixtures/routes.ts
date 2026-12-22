/**
 * The route tables the specs assert against.
 *
 * These are hand-mirrored from `src/lib/navigation/sections.ts` and
 * `src/lib/settings/sections.ts` on purpose: importing them would drag
 * `@lucide/svelte` components through Playwright's TypeScript transform, and a
 * table that reads itself from the code under test cannot catch the code
 * changing. `navigation.e2e.ts` and `settings-mobile.e2e.ts` each open with a
 * test that compares the rendered nav to these lists, so drift fails loudly in
 * one obvious place rather than silently shrinking coverage.
 */

export interface NavDestination {
	href: string;
	/** The nav label — also the group kicker's sibling text in the sidebar. */
	label: string;
	/** The nav group, which the shell renders as the header eyebrow. */
	group: string;
	/**
	 * The `<h1>` the shell shows. Equal to `label` unless the page overrides it
	 * through `setPageTitle` — two routes deliberately do.
	 */
	title: string;
}

export const NAV_DESTINATIONS: NavDestination[] = [
	// Daily
	// /home overrides the title with a greeting built from the signed-in email
	// local part (`src/routes/(app)/home/+page.svelte`).
	{ href: '/home', label: 'Home', group: 'Daily', title: 'Hey ada' },
	{ href: '/today', label: 'Today', group: 'Daily', title: 'Today' },
	// Listed because the mocked `/v1/community/me` says the board is enabled;
	// with `enabled: false` the shell leaves it out.
	{ href: '/community', label: 'Community', group: 'Daily', title: 'Community' },

	// Knowledge
	{ href: '/vault', label: 'Vault', group: 'Knowledge', title: 'Vault' },
	{ href: '/brain', label: 'Brain', group: 'Knowledge', title: 'Brain' },
	{ href: '/memories', label: 'Memories', group: 'Knowledge', title: 'Memories' },
	{ href: '/spaces', label: 'Spaces', group: 'Knowledge', title: 'Spaces' },
	// /import's PageHeader title is the page's own name for itself.
	{ href: '/import', label: 'Import', group: 'Knowledge', title: 'Capture anything' },

	// Work
	{ href: '/chat', label: 'Chat', group: 'Work', title: 'Chat' },
	{ href: '/memos', label: 'Notebook', group: 'Work', title: 'Notebook' },
	{ href: '/tasks', label: 'Tasks', group: 'Work', title: 'Tasks' },

	// Workspace
	// Listed because the mocked `/v1/teams` puts this user in one.
	{ href: '/teams', label: 'Teams', group: 'Workspace', title: 'Teams' },
	{ href: '/settings', label: 'Settings', group: 'Workspace', title: 'Settings' }
];

/**
 * Pages that cannot work in production yet (`src/lib/shipped-features.ts`).
 * Nothing links to them, but the routes still render and keep their names.
 */
export const UNSHIPPED_DESTINATIONS: NavDestination[] = [
	{ href: '/visual-search', label: 'Visual search', group: 'Knowledge', title: 'Visual search' },
	{ href: '/artifacts', label: 'Artifacts', group: 'Knowledge', title: 'Artifacts' },
	{ href: '/agents', label: 'Agents', group: 'Work', title: 'Agents' },
	{ href: '/jobs', label: 'Jobs', group: 'Work', title: 'Jobs' },
	{ href: '/workspace', label: 'Code', group: 'Work', title: 'Code' },
	{ href: '/router', label: 'Router', group: 'Intelligence', title: 'Router' }
];

/**
 * Pages that work but are not about notes or tasks (`parked` in
 * `src/lib/navigation/sections.ts`). Reachable by URL only.
 */
export const PARKED_DESTINATIONS: NavDestination[] = [
	{ href: '/dashboard', label: 'Dashboard', group: 'Daily', title: 'Dashboard' },
	{ href: '/insights', label: 'Insights', group: 'Daily', title: 'Insights' },
	{ href: '/reflect', label: 'Reflect', group: 'Daily', title: 'Reflect' },
	{ href: '/recap', label: 'Recap', group: 'Daily', title: 'Recap' },
	{ href: '/studio', label: 'Studio', group: 'Work', title: 'Studio' },
	{ href: '/skills', label: 'Skills', group: 'Work', title: 'Skills' },
	{ href: '/analytics', label: 'Analytics', group: 'Intelligence', title: 'Analytics' },
	{ href: '/marketplace', label: 'Marketplace', group: 'Workspace', title: 'Marketplace' }
];

export const NAV_GROUP_ORDER = ['Daily', 'Knowledge', 'Work', 'Workspace'];

/** `src/routes/(app)/{achievements,health,boards,workflows}/+page.ts`. */
export const REDIRECTS: { from: string; to: string; title: string; eyebrow: string }[] = [
	{ from: '/achievements', to: '/today/achievements', title: 'Achievements', eyebrow: 'Daily' },
	{ from: '/health', to: '/today/health', title: 'Health', eyebrow: 'Daily' },
	// The boards page sets no title of its own, so the shell names the section.
	{ from: '/boards', to: '/teams/boards', title: 'Teams', eyebrow: 'Workspace' },
	{ from: '/workflows', to: '/studio', title: 'Studio', eyebrow: 'Work' }
];

export interface SettingsDestination {
	href: string;
	/** Label in the picker. */
	title: string;
	/** The shell `<h1>` after landing. */
	heading: string;
	group: string;
	/** True when the destination lives outside /settings. */
	external?: boolean;
	/** True when the link leaves the app entirely (another site, or mailto). */
	offsite?: boolean;
}

export const SETTINGS_DESTINATIONS: SettingsDestination[] = [
	{ href: '/settings/appearance', title: 'Appearance', heading: 'Appearance', group: 'Personal' },
	{ href: '/settings/chat', title: 'Chat', heading: 'Chat', group: 'Personal' },
	{ href: '/settings/soul', title: 'Personality', heading: 'Personality', group: 'Personal' },
	{
		href: '/settings/notifications',
		title: 'Notifications',
		heading: 'Notifications',
		group: 'Personal'
	},
	{
		href: '/settings/intelligence',
		title: 'Intelligence',
		heading: 'Intelligence',
		group: 'Intelligence'
	},
	{
		href: '/settings/connections',
		title: 'Connections',
		heading: 'Connections',
		group: 'Connections'
	},
	{
		href: '/settings/agent-connections',
		title: 'Connect your AI assistant',
		heading: 'Connect your AI assistant',
		group: 'Connections'
	},
	// The settings layout names every sub-section from `settings/sections.ts`,
	// and that wins over the page's own `PageHeader` title ("Data Access") —
	// so the shell heading matches the picker label, capitalisation included.
	{ href: '/settings/billing', title: 'Plan', heading: 'Plan', group: 'Account' },
	{ href: '/settings/account', title: 'Account', heading: 'Account', group: 'Account' },
	{
		href: '/settings/install',
		title: 'Install on your computer',
		heading: 'Install on your computer',
		group: 'Tools'
	},
	{
		href: '/settings/setup',
		title: 'Take the tour',
		heading: 'Take the tour',
		group: 'Tools'
	},
	{
		href: '/settings/diagnostics',
		title: 'Diagnostics',
		heading: 'Diagnostics',
		group: 'Tools'
	},
	// Off-site rows never land in the shell, so `heading` is unused for them.
	{
		href: 'https://discord.gg/q54PnEE97',
		title: 'Join us on Discord',
		heading: '',
		group: 'Help',
		offsite: true
	},
	{
		href: 'mailto:fernando@facorreia.com',
		title: 'Email support',
		heading: '',
		group: 'Help',
		offsite: true
	}
];

/**
 * Sub-routes that shipped without a single inbound link anywhere in
 * the product. They are called out separately so a regression names itself.
 */
export const PREVIOUSLY_ORPHANED = ['/settings/notifications', '/settings/soul'];

/** Settings pages that work but are reachable by URL only (`parked`). */
export const PARKED_SETTINGS: SettingsDestination[] = [
	{
		href: '/settings/self-improvement',
		title: 'Self-improvement',
		heading: 'Self-improvement',
		group: 'Intelligence'
	},
	{
		href: '/settings/server',
		title: 'Server connection',
		heading: 'Server connection',
		group: 'Connections'
	},
	{ href: '/settings/data-access', title: 'Data access', heading: 'Data access', group: 'Data' }
];
