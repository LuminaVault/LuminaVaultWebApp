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
