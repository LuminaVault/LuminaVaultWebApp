import { describe, expect, it } from 'vitest';

import { FUNNEL_STEPS } from './funnel.js';
import { createFunnelTelemetry, FUNNEL_STEP_ANALYTICS_NAMES } from './funnel-telemetry.js';

function fakeSink() {
	const events: Array<{ event: string; props?: Record<string, unknown> }> = [];
	return {
		events,
		capture(event: string, props?: Record<string, unknown>) {
			events.push({ event, props });
		}
	};
}

function setup() {
	const sink = fakeSink();
	let clock = 1_000;
	const telemetry = createFunnelTelemetry({ sink, now: () => clock });
	return { sink, telemetry, tick: (ms: number) => (clock += ms) };
}

describe('funnel telemetry', () => {
	it('names every web step, using the iOS analytics names', () => {
		for (const step of FUNNEL_STEPS) expect(FUNNEL_STEP_ANALYTICS_NAMES[step]).toBeTruthy();
		expect(FUNNEL_STEP_ANALYTICS_NAMES['pain-points']).toBe('pain_points');
		expect(FUNNEL_STEP_ANALYTICS_NAMES.swipe).toBe('swipe_cards');
	});

	it('reports time on screen when advancing', () => {
		const { sink, telemetry, tick } = setup();
		telemetry.view('goal');
		tick(2_500);
		telemetry.advance('goal');
		expect(sink.events).toEqual([
			{ event: 'web_onboarding_funnel_view', props: { step: 'goal' } },
			{ event: 'web_onboarding_funnel_advance', props: { step: 'goal', duration_ms: 2_500 } }
		]);
	});

	it('advancing before any view reports zero rather than a bogus duration', () => {
		const { sink, telemetry } = setup();
		telemetry.advance('welcome');
		expect(sink.events[0].props).toEqual({ step: 'welcome', duration_ms: 0 });
	});

	it('sorts and joins multi-select answers', () => {
		const { sink, telemetry } = setup();
		telemetry.answer('pain-points', ['forgetting', 'context_switching']);
		telemetry.answer('goal', 'research');
		expect(sink.events.map((e) => e.props)).toEqual([
			{ step: 'pain_points', value: 'context_switching,forgetting' },
			{ step: 'goal', value: 'research' }
		]);
	});

	it('reports each swipe card like iOS', () => {
		const { sink, telemetry } = setup();
		telemetry.swipe('card-2', false);
		expect(sink.events[0]).toEqual({
			event: 'web_onboarding_funnel_answer',
			props: { step: 'swipe_cards', card_id: 'card-2', agreed: false }
		});
	});

	it('back and completed carry the right names', () => {
		const { sink, telemetry } = setup();
		telemetry.back('sources');
		telemetry.completed();
		expect(sink.events).toEqual([
			{ event: 'web_onboarding_funnel_back', props: { step: 'capture_sources' } },
			{ event: 'web_onboarding_funnel_completed', props: undefined }
		]);
	});
});
