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
 * - Gateway: a messaging bridge (WhatsApp, Telegram, Matrix, ...)
 * - Keys: BYOK provider credentials ("Your keys, your models")
 */

export const BRAND = {
	name: 'LuminaVault',
	motto: 'Infra brain for AI agents',
	tagline: 'A vault that remembers. Agents that act.',
	subline:
		'LuminaVault is the infrastructure layer between your knowledge and your agents — capture anything, recall it anywhere, and let your AI act on it.'
} as const;

export const KICKERS = {
	hero: 'Infra brain / for AI agents',
	pipeline: 'Capture / Recall / Act',
	gateways: 'Gateways / Everywhere you talk',
	constellation: 'Constellation / Live',
	skills: 'Skills / Teach your brain',
	byo: 'Your keys / Your infra',
	connections: 'Vault / Connections',
	cta: 'The vault is open'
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
			body: 'Text, links, photos, voice — from the app, the share sheet, or any chat gateway. Every fragment is sealed into your vault as a lumen.'
		},
		{
			title: 'Recall',
			body: 'Lumens are embedded and linked into your constellation. Ask in plain language; your brain answers with sources.'
		},
		{
			title: 'Act',
			body: 'Hermes agents work on top of your vault — reminders, jobs, insights, and skills that run on schedule or on demand.'
		}
	],
	gateways: ['WhatsApp', 'Telegram', 'Matrix', 'Slack', 'Discord', 'ntfy', 'Mattermost', 'Email'],
	providers: ['Anthropic', 'OpenAI', 'Gemini', 'xAI', 'NVIDIA', 'Nous', 'OpenRouter', 'Ollama']
} as const;

export const EMPTY_STATES = {
	chat: 'Your brain is listening. Ask anything you have ever captured.',
	vault: 'Seal your first lumen — capture a note, a link, or a photo.',
	connections: 'Nothing linked yet. Open a gateway and your agents follow you everywhere.'
} as const;
