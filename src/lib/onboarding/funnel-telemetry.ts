/**
 * Telemetry for the `/welcome/[step]` conversion funnel.
 *
 * iOS has sent `onboarding_funnel_*` since HER-295
 * (`ConversionFunnelTelemetry.swift`); web sent nothing, so a web visitor who
 * left on screen three was invisible. These are the same events with this
 * app's `web_` prefix, and the `step` property uses the iOS analytics names
 * (`pain_points`, not the route's `pain-points`) so one PostHog funnel can
 * break down by platform without a mapping.
 *
 * Arrays are joined with commas: `TelemetryProperties` takes scalars only.
 */

import type { TelemetryEvent, TelemetryProperties } from '#lib/telemetry/posthog.js';
import type { FunnelStep } from './funnel.js';

/** Web step id → the name iOS reports. `recap` exists only on web. */
export const FUNNEL_STEP_ANALYTICS_NAMES: Record<FunnelStep, string> = {
	welcome: 'welcome',
	goal: 'goal',
	'pain-points': 'pain_points',
	'social-proof': 'social_proof',
	swipe: 'swipe_cards',
	solution: 'personalised_solution',
	sources: 'capture_sources',
	processing: 'processing',
	recap: 'recap'
};

/** The slice of `#lib/telemetry/posthog.js` this uses, so tests can fake it. */
export interface FunnelTelemetrySink {
	capture(event: TelemetryEvent, properties?: TelemetryProperties): void;
}

/** Loaded lazily for the same reason as `guided-start.svelte.ts`: keeps `$env` out of tests. */
const lazySink: FunnelTelemetrySink = {
	capture(event, properties) {
		void import('#lib/telemetry/posthog.js')
			.then((module) => module.telemetry.capture(event, properties))
			.catch(() => {
				// Analytics never surfaces as an app error.
			});
	}
};

export interface FunnelTelemetryOptions {
	sink?: FunnelTelemetrySink;
	now?: () => number;
}

export function createFunnelTelemetry({
	sink = lazySink,
	now = Date.now
}: FunnelTelemetryOptions = {}) {
	let shownAt: number | null = null;
	const name = (step: FunnelStep) => FUNNEL_STEP_ANALYTICS_NAMES[step];

	return {
		/** A screen appeared. Starts the clock `advance` reports. */
		view(step: FunnelStep) {
			shownAt = now();
			sink.capture('web_onboarding_funnel_view', { step: name(step) });
		},

		/** Continue tapped. `duration_ms` is time on the screen, as iOS sends it. */
		advance(step: FunnelStep) {
			const durationMs = shownAt === null ? 0 : Math.max(0, Math.round(now() - shownAt));
			sink.capture('web_onboarding_funnel_advance', { step: name(step), duration_ms: durationMs });
		},

		back(step: FunnelStep) {
			sink.capture('web_onboarding_funnel_back', { step: name(step) });
		},

		/** The final pick on a question screen. Multi-selects are sorted and comma-joined. */
		answer(step: FunnelStep, value: string | readonly string[]) {
			const joined = typeof value === 'string' ? value : [...value].sort().join(',');
			sink.capture('web_onboarding_funnel_answer', { step: name(step), value: joined });
		},

		/** One swipe card, agreed or not — the same shape as iOS's `answerSwipe`. */
		swipe(cardId: string | number, agreed: boolean) {
			sink.capture('web_onboarding_funnel_answer', {
				step: name('swipe'),
				card_id: cardId,
				agreed
			});
		},

		/** The last screen's Continue: the questionnaire is done. */
		completed() {
			sink.capture('web_onboarding_funnel_completed');
		}
	};
}

export type FunnelTelemetry = ReturnType<typeof createFunnelTelemetry>;
