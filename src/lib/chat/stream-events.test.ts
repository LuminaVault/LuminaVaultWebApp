import { describe, expect, it } from 'vitest';
import { parseStreamEvent } from './stream-events';

function encode(obj: unknown): Uint8Array {
	return new TextEncoder().encode(JSON.stringify(obj));
}

describe('parseStreamEvent', () => {
	it('parses token events', () => {
		const event = parseStreamEvent(encode({ type: 'token', payload: 'hello' }));
		expect(event).toEqual({ kind: 'token', delta: 'hello' });
	});

	it('parses snake_case follow_ups', () => {
		const event = parseStreamEvent(
			encode({ type: 'follow_ups', payload: ['What next?', 'Tell me more'] })
		);
		expect(event).toEqual({
			kind: 'followUps',
			suggestions: ['What next?', 'Tell me more']
		});
	});

	it('parses source hits', () => {
		const event = parseStreamEvent(
			encode({
				type: 'source',
				payload: { id: '00000000-0000-4000-8000-000000000001', content: 'memo', distance: 0.2 }
			})
		);
		expect(event.kind).toBe('source');
		if (event.kind === 'source') {
			expect(event.hit.content).toBe('memo');
		}
	});

	it('parses error and done', () => {
		expect(parseStreamEvent(encode({ type: 'done' }))).toEqual({ kind: 'done' });
		expect(parseStreamEvent(encode({ type: 'error', payload: 'boom' }))).toEqual({
			kind: 'error',
			message: 'boom'
		});
	});

	it('parses multiplexed parallel candidate deltas', () => {
		const progress = {
			executionID: '00000000-0000-4000-8000-000000000001',
			kind: 'outputDelta',
			outputID: '00000000-0000-4000-8000-000000000002',
			role: 'Skeptic',
			stage: 'revision',
			round: 2,
			delta: 'Counterpoint'
		};
		const event = parseStreamEvent(encode({ type: 'parallel', payload: progress }));
		expect(event).toEqual({ kind: 'parallel', progress });
	});
});

describe('hermes_run', () => {
	function frame(obj: unknown): Uint8Array {
		return new TextEncoder().encode(JSON.stringify(obj));
	}

	it('parses the run pointer', () => {
		const parsed = parseStreamEvent(
			frame({
				type: 'hermes_run',
				payload: {
					runID: 'b3f1c2d4-0000-4000-8000-000000000001',
					sessionID: 'sess-1',
					afterSeq: 0,
					startedAt: '2026-09-18T10:00:00Z'
				}
			})
		);
		expect(parsed.kind).toBe('hermesRun');
		if (parsed.kind !== 'hermesRun') return;
		expect(parsed.ref.runID).toBe('b3f1c2d4-0000-4000-8000-000000000001');
		expect(parsed.ref.sessionID).toBe('sess-1');
	});

	it('still reports an event type it does not know as unknown', () => {
		// The web parser has always had this fallback, which is why web never
		// needed the tolerance release that iOS did.
		expect(parseStreamEvent(frame({ type: 'not_a_real_event' })).kind).toBe('unknown');
	});
});

describe('parseStreamEvent errors with recovery actions', () => {
	it('carries the code and recovery actions of a detailed error', () => {
		const event = parseStreamEvent(
			encode({
				type: 'error',
				payload: "You've used today's free messages.",
				code: 'free_lane_exhausted',
				cta: ['add_key', 'switch_to_managed', 'not_a_token']
			})
		);
		expect(event).toEqual({
			kind: 'error',
			message: "You've used today's free messages.",
			code: 'free_lane_exhausted',
			cta: ['add_key', 'switch_to_managed']
		});
	});

	it('leaves a plain error without code or actions', () => {
		expect(parseStreamEvent(encode({ type: 'error', payload: 'boom' }))).toEqual({
			kind: 'error',
			message: 'boom'
		});
	});
});
