/**
 * Features whose UI exists but which cannot work in production today.
 *
 * Mirrors the "Do not market" list in `marketing/features.md` and the iOS
 * `ShippedFeatures` enum. A control a user can see must work (App Store
 * guideline 2.1 applies to the iOS twin; the web follows the same rule).
 * Flip a flag to `true` once the feature works end to end in production.
 */
export const SHIPPED = {
	/** Best of N, Debate, Consensus, Specialists: ensembles are off in production. */
	multiModelAnswers: false,
	/** WhatsApp, Telegram, Slack, ...: per-user gateway setup needs Docker the API pod lacks. */
	messagingGateways: false,
	/** Linking your own Hermes server: no end-to-end production run recorded. */
	bringYourOwnHermes: false
} as const;
