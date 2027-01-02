/**
 * LuminaVault domain language — single source for brand copy and the
 * terminology glossary. Route new marketing/empty-state strings through here
 * so a later Paraglide (i18n) migration touches one file.
 *
 * Glossary (apply in eyebrows, empty states, onboarding — never nav labels):
 * - Vault: the encrypted store ("Unseal your vault")
 * - Lumen: one captured memory fragment / graph node ("1,204 lumens")
 * - Recall: retrieval/search ("Recall anything")
 * - Constellation: the brain graph / connected knowledge
 * - Keys: BYOK provider credentials ("Your keys, your models")
 */

export const BRAND = {
	name: 'LuminaVault',
	motto: 'Your calm Markdown second brain',
	tagline: 'Write plainly. Find anything. Think clearly.',
	subline:
		'LuminaVault is a calm, fast, zero-setup Markdown second brain — capture notes and links, organize them in folders, and ask grounded questions with inline citations.'
} as const;

export const KICKERS = {
	hero: 'Markdown second brain',
	pipeline: 'Capture / Organize / Recall',
	constellation: 'Knowledge graph',
	skills: 'Routines',
	byo: 'Your keys / Your data',
	connections: 'Integrations',
	cta: 'Start writing'
} as const;

/**
 * Where the landing page sends people. A stranger has no account, so every
 * primary call to action creates one; "Sign in" stays in the nav and footer
 * for people who already have a vault.
 */
export const CTA = {
	primary: { label: 'Create your vault', href: 'register' },
	signIn: { label: 'Sign in', href: 'login' },
	constellation: { label: 'Open the constellation', href: 'register' }
} as const;

/**
 * The native apps, for the landing page.
 *
 * `href: null` means "render this muted as coming soon" — neither store listing
 * exists yet, and a button pointing at a dead URL is worse than one that admits
 * it is not ready. Filling in an href is the only change needed to make a
 * button live; `AppLinks.svelte` needs no edit.
 *
 * iOS ships through TestFlight first, so its label says beta rather than
 * pretending to be an App Store listing.
 */
export type AppLink = {
	platform: 'ios' | 'android';
	label: string;
	pendingLabel: string;
	href: string | null;
};

export const APP_LINKS: AppLink[] = [
	{
		platform: 'ios',
		label: 'Join the iOS beta',
		pendingLabel: 'iOS — coming soon',
		// TestFlight, not the App Store: the app is in beta, so the label says
		// beta and the button is honest about what it opens.
		href: 'https://testflight.apple.com/join/s1qKaww4'
	},
	{
		platform: 'android',
		label: 'Get it on Google Play',
		pendingLabel: 'Android — coming soon',
		href: null
	}
];

/**
 * The founder's X account, linked from the landing nav, and the invite to the
 * LuminaVault channel of the Discord server, linked from the footer and settings.
 */
export const SOCIAL = {
	x: 'https://x.com/fatc88',
	discord: 'https://discord.gg/q54PnEE97'
} as const;

export const LEGAL_LINKS = [
	{ label: 'Privacy', href: '/privacy' },
	{ label: 'Terms', href: '/terms' },
	{ label: 'Support', href: '/support' }
] as const;

export const LANDING = {
	pipeline: [
		{
			title: 'Capture',
			body: 'Notes, links, photos, and voice — saved cleanly as Markdown in your vault from the web app, iOS, or an import.'
		},
		{
			title: 'Organize',
			body: 'Group notes into Spaces and folders, track extracted tasks, and link ideas together naturally.'
		},
		{
			title: 'Recall',
			body: 'Search and ask in plain language — get grounded answers with inline citations back to your own notes.'
		}
	]
} as const;

export const EMPTY_STATES = {
	chat: 'Your brain is listening. Ask anything you have ever captured.',
	vault: 'Seal your first lumen — capture a note, a link, or a photo.',
	connections:
		'Nothing linked yet. Connect Claude Code or another MCP client and your agents share one memory.'
} as const;
