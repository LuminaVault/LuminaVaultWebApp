/**
 * Privacy Policy and Terms of Service — plain-language, structured so the
 * pages render from data and a later Paraglide migration touches one file.
 *
 * Facts are drawn from the repo, not invented:
 * - README.md "Privacy-first": per-tenant encryption (AES-GCM), encrypted backups, JWT multi-tenancy
 * - docs/GTM_PACKAGING.md: SaaS (hosted API + managed Hermes) vs Bundle/BYO
 * - LuminaVaultServer/docs/hetzner-deployment.md: EU data residency (Falkenstein, Germany)
 * - LuminaVaultServer/docs/backup.md: age-encrypted off-site backups, 7 daily / 4 weekly / 6 monthly
 * - LuminaVaultServer/Sources/App/Auth/AuthService.swift: 14-day trial on registration
 * - LuminaVaultClient/docs/APP-STORE-SUBMISSION.md §2: SDKs — Sentry, PostHog, RevenueCat, Apple/Google sign-in, HealthKit
 * - LuminaVaultClient/.../Utilities/Config.swift: support email
 * - LuminaVaultServerV2/internal/modules/calendar, backup and skills/tools_external.go: what Google data is read, kept and deleted
 *
 * The operator's name (`LEGAL.entity`) was given by the owner on 2026-12-23.
 */

export interface LegalSection {
	/** Stable anchor for sections other pages link to. Defaults to `section-N`. */
	id?: string;
	heading: string;
	paragraphs?: string[];
	bullets?: string[];
	/** Paragraphs rendered after the bullets. */
	after?: string[];
}

export interface LegalDocument {
	/** Page title — used in `<title>` and the `<h1>`. */
	title: string;
	/** One sentence for `<meta name="description">` and the page lede. */
	summary: string;
	sections: LegalSection[];
}

/** Where the Community Guidelines live: the `community` section of the Terms. */
export const COMMUNITY_GUIDELINES_ANCHOR = 'community';

export const LEGAL = {
	/** ISO date; rendered as prose on the page. */
	effectiveDate: '2026-12-23',
	supportEmail: 'fernando@facorreia.com',
	/** Operator of the service. */
	entity: 'FC2S',
	product: 'LuminaVault'
} as const;

const entity = `${LEGAL.product} (operated by ${LEGAL.entity})`;

export const PRIVACY: LegalDocument = {
	title: 'Privacy Policy',
	summary:
		'What LuminaVault stores, where it lives, who else touches it, and how to get it back or delete it.',
	sections: [
		{
			heading: 'Who is responsible',
			paragraphs: [
				`${entity} runs the LuminaVault service: the hosted API, the web app and the iOS app. Questions about this policy go to ${LEGAL.supportEmail}.`,
				'If you run LuminaVault yourself — your own server, your own Hermes box, or both — you are the operator of that installation and this policy applies only to the parts we host for you, such as the web app itself.'
			]
		},
		{
			heading: 'What we store',
			paragraphs: ['Everything below exists so the product works. We do not sell any of it.'],
			bullets: [
				'Account: your email address, your phone number if you sign in with one, username, a hash of your password (never the password), sign-in method, and whether two-factor authentication is on.',
				'Your vault: notes, links, files, photos, the text of your voice notes and anything else you capture, plus the embeddings, wiki links and knowledge graph we derive from them so you can recall and ask questions about them.',
				'Voice recordings: when you record a voice note, the app sends the recording to our own server, which turns it into text and does not keep the audio. A note recorded offline waits on your device until it can be sent.',
				'Location: only when you turn it on for a note or photo in the iOS app, or allow it when your assistant needs to know where you are. With a note or photo we save the exact coordinates, how accurate they are and the name of the place. For the assistant we keep only your last location, which you can clear in Settings.',
				'Conversations: your chat with your agent, including the answers and the vault excerpts it cited.',
				'Configuration: Spaces, skills, scheduled jobs, your SOUL.md and the settings behind them. If you bring your own LLM keys, we store them encrypted and use them only for your requests.',
				'Gateways: the identifiers needed to connect a messaging service you choose (WhatsApp, Telegram, Matrix, Slack, Discord, ntfy, Mattermost, email) and the messages you route through it.',
				'Health: only if you connect Apple Health in the iOS app, the categories you allow. Health data is never used for advertising or sold.',
				'Devices and sessions: refresh tokens, web-pairing codes, push notification tokens, and the IP address and timestamp of sign-ins for security and rate limiting.',
				'Billing: your subscription tier and its expiry. Payment itself happens through Apple and RevenueCat; we never see your card.',
				'Diagnostics: crash reports and performance traces, and product analytics events (which screens and actions, tied to your user id, never the content of your vault).'
			]
		},
		{
			heading: 'Where it lives',
			bullets: [
				'The hosted API, database and vault files run on Hetzner servers in the European Union (Falkenstein, Germany).',
				'The web app is served by Cloudflare. It talks to the API directly from your browser; Cloudflare does not proxy your vault traffic.',
				'Each account is its own tenant, kept apart by the server. LLM keys and other credentials you give us are encrypted at rest with a per-account key (AES-GCM), and all traffic is over TLS.',
				'Backups are encrypted before they leave the server and stored off-site. They rotate on a 7 daily / 4 weekly / 6 monthly schedule, so deleted data can persist in an encrypted backup for up to six months.',
				'Bring-your-own installations keep the data on your infrastructure. We only see what your clients send to the parts we host.'
			]
		},
		{
			heading: 'AI providers you choose',
			paragraphs: [
				'To answer a question, your agent sends the relevant excerpts of your vault together with your prompt to a large language model. Which provider depends on you:',
				'With your own keys, requests go straight to the provider you configured: Anthropic, OpenAI or Google Gemini, or another provider you set up before we narrowed that list. If you connect a local model, those requests stay on your own machine or network. Each provider’s terms and privacy policies apply to what they receive.',
				'On the hosted service, requests go to Anthropic (Claude). If Anthropic does not answer, a request can go to OpenRouter, which passes it to a model run by another company. Each of them receives only what that request needs, and its own terms apply.',
				'The iOS app asks for your permission before it sends anything to an AI provider. We do not use your vault to train models.'
			]
		},
		{
			id: 'google',
			heading: 'Google services you connect',
			paragraphs: [
				'Connecting Google Drive, Google Calendar or Gmail is optional, and each has its own permission. We store the email address of the Google account and the access keys Google gives us. The keys are encrypted with your per-account key.'
			],
			bullets: [
				'Google Drive: we save a ZIP of your full export to a “Lumina Backups” folder in your Drive, on the schedule you pick, and keep the last three. It holds your notes, files, conversations, agent rooms, memories and SOUL.md, including anything in them that came from other apps you connected. We do not encrypt the ZIP, so anyone who can open your Drive can read it. We can only see files that LuminaVault created there.',
				'Google Calendar: we copy events from your main calendar, from a week back to a month ahead: title, notes, place, times, organiser and guests. We use them to show your schedule, find notes that matter for a meeting and answer your questions. We add an event only when you ask.',
				'Gmail: when you ask about your inbox, or a skill you use needs it, we read the sender, subject, date, short preview and unread or important marks of inbox messages from the last 24 hours. We do not read full messages, and we cannot send or delete mail. We keep no copy of your inbox, but an answer about it stays in that conversation.'
			],
			after: [
				'When a question or skill uses your calendar or inbox, those details go to the AI provider described above so it can answer. We do not sell Google data, use it for advertising or use it to train AI models. Nobody at LuminaVault reads it unless you agree to it for specific data, it is needed for security, or the law requires it.',
				'LuminaVault’s use of information received from Google APIs will adhere to the Google API Services User Data Policy (https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements.',
				'You can disconnect each service in Settings. Disconnecting Calendar deletes the events we copied. Backups already in your Drive are yours: they stay there until you delete them, even if you delete your LuminaVault account. To remove LuminaVault’s access on Google’s side too, for example after deleting your account, go to https://myaccount.google.com/connections.'
			]
		},
		{
			heading: 'Other services we rely on',
			bullets: [
				'Hetzner — server hosting (EU).',
				'Cloudflare — hosting and delivery of the web app.',
				'PostHog (EU region) — product analytics: which screens and actions, keyed to your user id. No vault content, no cross-site tracking, no advertising identifiers.',
				'Sentry — crash and performance reports from the iOS app.',
				'RevenueCat and Apple — subscriptions bought in the iOS app.',
				'Resend — for emails from us, such as verification codes and password resets. We do not send any at the moment.',
				'Apple and Google — only if you sign in with them; we receive your email address and an account identifier. Connecting Google Drive, Calendar or Gmail is separate and described above.',
				'Apple — if you use voice mode in the iOS app, Apple may process the audio on its servers to turn it into text.',
				'Apple — if you share your location in the iOS app, Apple receives the coordinates to find the name of the place.',
				'Jina — reads the page behind a link you save, when we cannot read enough of it ourselves. It receives the address of the link.',
				'Open-Meteo — weather forecasts, if you have saved a location. It receives the coordinates, not who you are.'
			],
			after: [
				'Each of them processes data on our behalf and under their own agreements. We do not share your data with anyone else unless the law requires it or you ask us to.'
			]
		},
		{
			heading: 'How long we keep it',
			bullets: [
				'Account and vault data: as long as your account exists. Delete something and it is gone from the live service immediately and from backups within six months.',
				'Google connections: the access keys until you disconnect the last Google service or delete your account; copied calendar events until you disconnect Calendar or delete your account.',
				'Sessions and pairing codes: until they expire or you sign out.',
				'Sign-in and rate-limit records: up to 90 days.',
				'Diagnostics and analytics: up to 12 months.',
				'Emails we send you: not retained beyond the provider’s delivery logs.'
			]
		},
		{
			heading: 'Your choices and rights',
			paragraphs: [
				`You can export your vault and delete your account from the apps, or by writing to ${LEGAL.supportEmail}. If you are in the EU, UK or another place with data-protection rights, you can also ask us to access, correct, restrict or move your data, and complain to your supervisory authority. We answer within 30 days.`,
				'You can turn off analytics events in the iOS app settings; the web app sends none when it is built without an analytics key.'
			]
		},
		{
			heading: 'Security',
			paragraphs: [
				'Credentials encrypted at rest, TLS in transit, short-lived signed tokens, optional two-factor authentication, rate limiting on every sign-in path and outbound request filtering on the server. No system is perfect: if we learn of a breach that affects you, we tell you without undue delay.'
			]
		},
		{
			heading: 'Children',
			paragraphs: [
				'LuminaVault is not directed at children. Do not create an account if you are under 16, or under the age at which you can consent to data processing where you live.'
			]
		},
		{
			heading: 'Changes',
			paragraphs: [
				'When this policy changes we update the effective date at the top of this page. For a change that affects what we collect or share, we also tell you by email or in the app before it takes effect.'
			]
		}
	]
};

export const SUPPORT: LegalDocument = {
	title: 'Support',
	summary: 'How to get help with LuminaVault, and how to export or delete your data.',
	sections: [
		{
			heading: 'Contact',
			paragraphs: [
				`Write to ${LEGAL.supportEmail}. Say which app you use (web or iPhone) and what you expected to happen. We answer within two working days.`
			]
		},
		{
			heading: 'Account and sign-in',
			bullets: [
				'Forgot your password: write to us from the email address on the account and we will help you back in.',
				'You can also sign in with Apple or Google, or with a passkey in the iOS app, if you set that up.'
			]
		},
		{
			heading: 'Export your data',
			paragraphs: [
				'Settings > Account > “Download my vault” gives you a ZIP of your notes as plain markdown and your files, plus your conversations, agent rooms, memories and SOUL.md. The notes open in any text editor.'
			]
		},
		{
			heading: 'Delete your account',
			paragraphs: [
				`On iPhone: Settings > Privacy & Data > Delete account. You can also write to ${LEGAL.supportEmail}. Deletion is described in the Privacy Policy.`
			]
		},
		{
			heading: 'AI answers',
			paragraphs: [
				'Answers come from a language model and can be wrong. Each answer shows the notes it used, so you can check them. Which providers receive your data is listed in the Privacy Policy.'
			]
		}
	]
};

export const TERMS: LegalDocument = {
	title: 'Terms of Service',
	summary:
		'The agreement between you and LuminaVault for using the apps, the hosted service and the managed agents.',
	sections: [
		{
			heading: 'Who you are agreeing with',
			paragraphs: [
				`These terms are between you and ${entity}. By creating an account or using LuminaVault you accept them, together with the Privacy Policy. If you use LuminaVault for an organisation, you confirm you can accept them on its behalf.`
			]
		},
		{
			heading: 'Your account',
			bullets: [
				'Give us a real email address that you can read. It is how we reach you and how you get back into your account.',
				'Keep your password and any LLM keys you add to yourself. What happens under your account is your responsibility until you tell us it has been compromised.',
				'Usernames are lowercase letters, digits and hyphens, and a few names are reserved. We may reclaim a username that impersonates someone.',
				'One person, one account. You must be at least 16.'
			]
		},
		{
			heading: 'What LuminaVault is',
			paragraphs: [
				'LuminaVault is a vault for what you capture, a knowledge graph built from it, and an agent (Hermes) that can answer, act and run jobs on top of it. It comes in two packagings:'
			],
			bullets: [
				'Hosted: we run the API, the storage and the AI for you.',
				'Bring your own: you point the same apps at a Hermes box, and optionally a LuminaVault server, that you run. You are responsible for that infrastructure, its security and its costs.'
			]
		},
		{
			heading: 'Trial, plans and payment',
			bullets: [
				'Paid plans are not on sale yet: every feature is available without a subscription. Before any feature needs one, we tell you by email or in the app.',
				'When subscriptions start, they are bought and managed through the App Store on iOS. Apple’s terms govern billing, renewal, refunds and cancellation; cancel at least 24 hours before renewal to avoid the next charge.',
				'We may change prices or what a plan includes. Changes apply from your next renewal, and we tell you first.',
				'Bring-your-own LLM keys are billed to you by that provider, not by us.'
			]
		},
		{
			heading: 'Your content',
			paragraphs: [
				'What you put in your vault stays yours. You give us only the permission we need to store it, index it, back it up, send the relevant parts to the AI provider you chose, and show it back to you — and to nobody else. We do not use your content to train models.',
				'You are responsible for having the right to capture and process what you upload, including messages from other people that arrive through a gateway you connect.'
			]
		},
		{
			heading: 'AI answers',
			paragraphs: [
				'Answers, summaries, insights and actions are produced by large language models. They can be wrong, incomplete or out of date, even when they cite your vault. Check anything that matters before you rely on it, and do not use LuminaVault as a substitute for professional medical, legal or financial advice.',
				'Where your agent can act — send messages, run jobs, call skills — you decide what it is allowed to do and you own the outcome.'
			]
		},
		{
			heading: 'Acceptable use',
			paragraphs: ['Do not use LuminaVault to:'],
			bullets: [
				'break the law, or store or send content that is illegal where you or we are;',
				'harass, spam or deceive people through a gateway;',
				'probe, overload or interfere with the service, other tenants, or the isolation between them;',
				'resell access or build a competing service by scraping ours;',
				'circumvent plan limits, rate limits or safety measures.'
			],
			after: [
				'We may suspend or close an account that does any of these, with notice unless the harm is immediate.'
			]
		},
		{
			id: 'community',
			heading: 'Community content',
			paragraphs: [
				'The Community board is a shared space: what you post there is public to every LuminaVault member, unlike your vault. These Community Guidelines apply to every thread, reply and profile on it. You must accept them before you post.'
			],
			bullets: [
				'Zero tolerance: no objectionable content — harassment, hate, sexual content, violence or threats, content that encourages self-harm, spam, scams or deliberate misinformation — and no abusive users. We remove such content and suspend or ban the accounts behind it.',
				'Every post is checked automatically before others see it, and anything that fails the check is not published.',
				'You can report any post and block any member from the board. A blocked member’s posts disappear for you immediately.',
				'Moderators review reports and act on them within 24 hours — removing the content and, where warranted, the member who posted it.',
				'Posts marked as AI-generated, including the Daily Post, are written by LuminaVault’s AI. They can be wrong; treat them as conversation starters, not advice.',
				'Your handle and display name are the only parts of your account other members see. Do not share personal details about yourself or anyone else.'
			],
			after: [
				`To raise a concern about content or a member, report it from the post or write to ${LEGAL.supportEmail}.`
			]
		},
		{
			heading: 'Availability and changes',
			paragraphs: [
				'We aim for the service to be available all the time, but it is provided as it is and we do not promise uninterrupted operation. We may change, add or retire features. If we discontinue the hosted service we give you at least 30 days’ notice and a way to export your vault.',
				'Keep your own copy of anything you cannot afford to lose. Backups exist for disaster recovery, not as your archive.'
			]
		},
		{
			heading: 'Ending the agreement',
			paragraphs: [
				`You can delete your account at any time from the apps or by writing to ${LEGAL.supportEmail}; your data is removed as described in the Privacy Policy. We can end it if you break these terms or if we shut the service down, as described above.`
			]
		},
		{
			heading: 'Liability',
			paragraphs: [
				'To the extent the law allows: we are not liable for indirect or consequential loss, for lost data you did not back up, for the output of AI models, for third-party services you connect, or for infrastructure you run yourself; and our total liability for anything arising from these terms is limited to what you paid us in the twelve months before the claim. Nothing here limits liability that cannot be limited by law, including for fraud or for death or personal injury caused by negligence.'
			]
		},
		{
			heading: 'Governing law',
			paragraphs: [
				'These terms are governed by the law of the country in which the operator named above is established, and disputes go to its courts — without affecting protections you have as a consumer under the law of the country where you live.'
			]
		},
		{
			heading: 'Changes to these terms',
			paragraphs: [
				'When these terms change we update the effective date at the top of this page and, for material changes, tell you by email or in the app at least 14 days before they apply. Using LuminaVault after that date means you accept the new terms.'
			]
		},
		{
			heading: 'Contact',
			paragraphs: [LEGAL.supportEmail]
		}
	]
};
