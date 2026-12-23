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
	bringYourOwnHermes: false,
	/**
	 * Agents, Jobs, Artifacts, Code, agent runs and the setup prompts. All of
	 * them read from or run on a Hermes server, and production runs none.
	 */
	hermesAgents: false,
	/** Searching by picture: production has no image provider key, so it answers 503. */
	visualSearch: false,
	/** Settings › Plugins lists a catalog but cannot install anything from it. */
	plugins: false,
	/**
	 * The Cerberus router page. It works, but Managed always asks Anthropic
	 * first and own-key chat always uses the chosen model, so it changes little.
	 */
	modelRouter: false,
	/** Reading an answer aloud posts to /v1/tts, which production does not serve. */
	readAloud: false,
	/**
	 * The plugin that takes an own embeddings key. Production runs with
	 * embeddings off for everyone, so the key would never be used.
	 */
	ownEmbeddingsKey: false,
	/**
	 * Anything the service sends by email: password reset codes and team
	 * invitations. Production has no email provider (`EMAIL_KIND` is
	 * `logging`), so none of it arrives.
	 */
	outgoingEmail: false
} as const;
