/**
 * The funnel's shape and its answers.
 *
 * Steps are URL-addressable so the browser's back button moves between them
 * rather than leaving the funnel — a twelve-screen flow where "back" exits is
 * worse than no funnel at all.
 *
 * Three of the iOS app's twelve screens are deliberately not here:
 *
 *  - **comparison** carried "73% of knowledge workers re-research the same
 *    topic monthly", which `ComparisonTableView.swift` itself annotates as
 *    "Placeholder stat — replace with real reference post-launch". An invented
 *    statistic shown to strangers is not something to port. The comparison
 *    table's other rows are real product claims and survive inside
 *    `personalisedSolution`.
 *  - **valueDelivery** ended on "Start my 14-day trial →". Billing enforcement
 *    is off server-side and `/settings/billing` correctly tells users
 *    everything is unlocked during the beta, so there is no trial to start.
 *  - **notificationPrime** asked for APNs permission. There is no web push
 *    backend, so prompting would spend the one permission ask a browser gives
 *    you on something that delivers nothing.
 *
 * They can come back the moment each has something true behind it.
 */

export const FUNNEL_STEPS = [
	'welcome',
	'goal',
	'pain-points',
	'social-proof',
	'swipe',
	'solution',
	'sources',
	'processing',
	'recap'
] as const;

export type FunnelStep = (typeof FUNNEL_STEPS)[number];

export function isFunnelStep(value: string): value is FunnelStep {
	return (FUNNEL_STEPS as readonly string[]).includes(value);
}

export function stepIndex(step: FunnelStep): number {
	return FUNNEL_STEPS.indexOf(step);
}

/** Progress in [0, 1] for the bar along the top. */
export function progressFraction(step: FunnelStep): number {
	return (stepIndex(step) + 1) / FUNNEL_STEPS.length;
}

export function nextStep(step: FunnelStep): FunnelStep | null {
	return FUNNEL_STEPS[stepIndex(step) + 1] ?? null;
}

export function previousStep(step: FunnelStep): FunnelStep | null {
	const index = stepIndex(step);
	return index > 0 ? (FUNNEL_STEPS[index - 1] ?? null) : null;
}

export type FunnelAnswers = {
	goal: string | null;
	painPoints: string[];
	agreedCards: number[];
	sources: string[];
};

export const EMPTY_ANSWERS: FunnelAnswers = {
	goal: null,
	painPoints: [],
	agreedCards: [],
	sources: []
};

const STORAGE_KEY = 'lv_onboarding_answers';

/**
 * Answers survive a reload, because a twelve-screen funnel that forgets
 * everything on refresh is a funnel people abandon.
 *
 * Storage can throw or return nothing at all — private windows, cleared site
 * data, embedded webviews — so every path here has to produce usable answers
 * rather than propagate a failure into the first screen.
 */
export function readAnswers(): FunnelAnswers {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return { ...EMPTY_ANSWERS };
		const parsed = JSON.parse(raw) as Partial<FunnelAnswers>;
		return {
			goal: typeof parsed.goal === 'string' ? parsed.goal : null,
			painPoints: Array.isArray(parsed.painPoints) ? parsed.painPoints.filter(isString) : [],
			agreedCards: Array.isArray(parsed.agreedCards)
				? parsed.agreedCards.filter((value): value is number => typeof value === 'number')
				: [],
			sources: Array.isArray(parsed.sources) ? parsed.sources.filter(isString) : []
		};
	} catch {
		return { ...EMPTY_ANSWERS };
	}
}

export function writeAnswers(answers: FunnelAnswers): void {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(answers));
	} catch {
		// A funnel that cannot remember is still a funnel that can be finished.
	}
}

export function clearAnswers(): void {
	try {
		localStorage.removeItem(STORAGE_KEY);
	} catch {
		// Nothing to clean up if storage was never available.
	}
}

function isString(value: unknown): value is string {
	return typeof value === 'string';
}

const COMPLETED_KEY = 'lv_onboarding_completed';

/**
 * Whether this browser has been through the funnel.
 *
 * Deliberately local rather than server-tracked: `/v1/onboarding` latches
 * milestones that mean something to the product (soul configured, first
 * capture, first query), and "watched twelve marketing screens" is not one of
 * them. Treating unreadable storage as "already completed" is the safe default
 * — it sends the user straight to their vault instead of trapping them in a
 * funnel they cannot get out of.
 */
export function hasCompletedFunnel(): boolean {
	try {
		return localStorage.getItem(COMPLETED_KEY) === '1';
	} catch {
		return true;
	}
}

export function markFunnelCompleted(): void {
	try {
		localStorage.setItem(COMPLETED_KEY, '1');
	} catch {
		// `hasCompletedFunnel` fails open, so a write that cannot happen still
		// leaves the user able to move on.
	}
}
