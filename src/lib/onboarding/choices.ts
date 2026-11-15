/**
 * The conversion funnel's questions and answers, ported from the iOS app's
 * `ConversionFunnelChoices.swift`.
 *
 * The raw values are the contract: they are what gets persisted as the user's
 * answers and what any later analytics would group on, so they match the Swift
 * enum cases exactly. Only the labels are allowed to drift, and only where iOS
 * wording names something that does not exist on the web.
 */

import { SHIPPED } from '#lib/shipped-features.js';

export type FunnelGoalId =
	| 'rememberReading'
	| 'captureIdeas'
	| 'healthInsights'
	| 'knowledgeBase'
	| 'patternTracking'
	| 'justCurious';

export type FunnelPainPointId =
	| 'reExplainingContext'
	| 'scatteredNotes'
	| 'genericReplies'
	| 'forgetWhatLearned'
	| 'cloudPrivacy'
	| 'lostInsights';

export type FunnelCaptureSourceId =
	| 'safariArticles'
	| 'photos'
	| 'voiceMemos'
	| 'healthData'
	| 'hermesGateways'
	| 'manualNotes';

export type Choice<Id extends string> = {
	id: Id;
	emoji: string;
	label: string;
};

/** Screen 2 — a single pick. */
export const FUNNEL_GOALS: Choice<FunnelGoalId>[] = [
	{ id: 'rememberReading', emoji: '🧠', label: 'Remember everything I read' },
	{ id: 'captureIdeas', emoji: '💭', label: 'Capture ideas before they slip away' },
	{ id: 'healthInsights', emoji: '🩺', label: 'Make sense of my Health data' },
	{ id: 'knowledgeBase', emoji: '📚', label: 'Build a personal knowledge base' },
	{ id: 'patternTracking', emoji: '🎯', label: 'Track patterns in what I think + feel' },
	{ id: 'justCurious', emoji: '✨', label: 'Just curious — show me what you do' }
];

/** Screen 3 — pick as many as feel true. */
export const FUNNEL_PAIN_POINTS: Choice<FunnelPainPointId>[] = [
	{
		id: 'reExplainingContext',
		emoji: '😩',
		label: 'I waste time re-explaining context to ChatGPT'
	},
	{ id: 'scatteredNotes', emoji: '📑', label: 'My notes live in 5 different apps' },
	{
		id: 'genericReplies',
		emoji: '🤖',
		label: "AI replies feel generic — they don't sound like me"
	},
	{ id: 'forgetWhatLearned', emoji: '🔁', label: 'I forget what I already learned about a topic' },
	{ id: 'cloudPrivacy', emoji: '🔒', label: "I don't trust cloud AI with my private notes" },
	{ id: 'lostInsights', emoji: '💡', label: 'I save insights I never look at again' }
];

/**
 * Screen 8 — what should flow into the vault.
 *
 * Two labels differ from iOS on purpose. "Articles + links (Safari Share)" and
 * "Health data (workouts, sleep)" name an iOS share extension and HealthKit,
 * neither of which a browser can offer. The underlying preference is still
 * real — the vault receives this content from the iOS app or a gateway — so
 * the options stay and the labels drop the iOS-only mechanism.
 */
export const FUNNEL_CAPTURE_SOURCES: Choice<FunnelCaptureSourceId>[] = [
	{ id: 'safariArticles', emoji: '🌐', label: 'Articles + links' },
	{ id: 'photos', emoji: '📸', label: 'Photos + screenshots' },
	{ id: 'voiceMemos', emoji: '🎤', label: 'Voice memos' },
	{ id: 'healthData', emoji: '❤️', label: 'Health data (workouts, sleep)' },
	...(SHIPPED.messagingGateways
		? [{ id: 'hermesGateways', emoji: '💬', label: 'Telegram / Slack (via Hermes)' } as const]
		: []),
	{ id: 'manualNotes', emoji: '📝', label: 'Manual notes + memos' }
];

/** Screen 5 — statements the user swipes through. */
export const FUNNEL_SWIPE_CARDS: { id: number; statement: string }[] = [
	{
		id: 0,
		statement: "I've answered the same prompt 3 different ways because ChatGPT keeps forgetting."
	},
	{ id: 1, statement: "I screenshot articles I'll never read again." },
	{ id: 2, statement: 'I want AI that sounds like me, not a customer-service bot.' },
	{
		id: 3,
		statement: 'My notes app has hundreds of entries. None of them surface when I need them.'
	}
];

/**
 * Screen 6 — what each pain point maps to, so the "personalised solution"
 * screen answers the user's own picks rather than reciting a generic list.
 */
export const PAIN_POINT_ANSWERS: Record<FunnelPainPointId, string> = {
	reExplainingContext: 'Lumina remembers every capture. Persistent across sessions, automatically.',
	scatteredNotes: 'Everything lands in one inbox, then one vault you can query in a sentence.',
	genericReplies: 'SOUL.md mirrors your tone. Set it once. Every reply forever.',
	forgetWhatLearned: 'Daily patterns + contradictions, surfaced before coffee.',
	cloudPrivacy: 'Bring your own model keys, or run it on your own infrastructure.',
	lostInsights: 'Saved insights get linked into the graph, not buried in a list.'
};
