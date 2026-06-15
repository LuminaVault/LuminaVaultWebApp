import { describe, expect, it } from 'vitest';
import { SSEFrameParser } from './sse';

type QueryStreamEvent =
	| { type: 'token'; payload: string }
	| { type: 'done' }
	| { type: string; payload?: unknown };

function decodeEvent(data: Uint8Array): QueryStreamEvent {
	return JSON.parse(new TextDecoder().decode(data)) as QueryStreamEvent;
}

function runLines(lines: string[]): { events: QueryStreamEvent[]; hitDone: boolean } {
	const parser = new SSEFrameParser();
	const events: QueryStreamEvent[] = [];
	let hitDone = false;

	for (const line of lines) {
		const outcome = parser.feedLine(line);
		if (outcome.type === 'event') events.push(decodeEvent(outcome.data));
		if (outcome.type === 'done') {
			hitDone = true;
			break;
		}
	}

	if (!hitDone) {
		const flushed = parser.flush();
		if (flushed.type === 'event') events.push(decodeEvent(flushed.data));
	}

	return { events, hitDone };
}

function runBytes(wire: string): QueryStreamEvent[] {
	const parser = new SSEFrameParser();
	const events: QueryStreamEvent[] = [];
	const bytes = new TextEncoder().encode(wire);

	for (const outcome of parser.feedBytes(bytes)) {
		if (outcome.type === 'event') events.push(decodeEvent(outcome.data));
		if (outcome.type === 'done') break;
	}

	for (const outcome of parser.finishBytes()) {
		if (outcome.type === 'event') events.push(decodeEvent(outcome.data));
	}

	return events;
}

describe('SSEFrameParser', () => {
	it('yields one event per blank line', () => {
		const { events, hitDone } = runLines([
			'data: {"type":"token","payload":"hi"}',
			'',
			'data: {"type":"token","payload":" world"}',
			'',
			'data: {"type":"done"}',
			''
		]);

		expect(events).toEqual([
			{ type: 'token', payload: 'hi' },
			{ type: 'token', payload: ' world' },
			{ type: 'done' }
		]);
		expect(hitDone).toBe(false);
	});

	it('ignores comments and unknown fields', () => {
		const { events } = runLines([
			':ping',
			'',
			'event: token',
			'id: 7',
			'data: {"type":"token","payload":"a"}',
			'',
			':keepalive',
			'data: {"type":"done"}',
			''
		]);

		expect(events).toEqual([{ type: 'token', payload: 'a' }, { type: 'done' }]);
	});

	it('joins multi-line data payloads', () => {
		const { events } = runLines([
			'data: {"type":"token",',
			'data: "payload":"x"}',
			''
		]);

		expect(events).toEqual([{ type: 'token', payload: 'x' }]);
	});

	it('terminates on [DONE] sentinel', () => {
		const parser = new SSEFrameParser();
		const lines = [
			'data: {"type":"token","payload":"first"}',
			'',
			'data: [DONE]',
			'',
			'data: {"type":"token","payload":"after"}',
			''
		];

		const events: QueryStreamEvent[] = [];
		let hitDone = false;

		for (const line of lines) {
			const outcome = parser.feedLine(line);
			if (outcome.type === 'event') events.push(decodeEvent(outcome.data));
			if (outcome.type === 'done') {
				hitDone = true;
				break;
			}
		}

		expect(events).toEqual([{ type: 'token', payload: 'first' }]);
		expect(hitDone).toBe(true);
	});

	it('flush emits trailing frame without blank line', () => {
		const { events } = runLines(['data: {"type":"token","payload":"final"}']);
		expect(events).toEqual([{ type: 'token', payload: 'final' }]);
	});

	it('parses realistic LF-delimited wire bytes from iOS vectors', () => {
		const wire =
			'data: {"type":"token","payload":"I"}\n\n' +
			'data: {"type":"token","payload":" am"}\n\n' +
			'data: {"type":"token","payload":" fine"}\n\n' +
			'data: {"type":"done"}\n\n';

		expect(runBytes(wire)).toEqual([
			{ type: 'token', payload: 'I' },
			{ type: 'token', payload: ' am' },
			{ type: 'token', payload: ' fine' },
			{ type: 'done' }
		]);
	});

	it('parses CRLF wire bytes', () => {
		const wire = 'data: {"type":"token","payload":"x"}\r\n\r\ndata: {"type":"done"}\r\n\r\n';
		expect(runBytes(wire)).toEqual([{ type: 'token', payload: 'x' }, { type: 'done' }]);
	});

	it('handles arbitrary chunk splits', () => {
		const wire = 'data: {"type":"token","payload":"chunk"}\n\ndata: {"type":"token","payload":"split"}\n\n';
		const bytes = new TextEncoder().encode(wire);

		for (let splitAt = 1; splitAt < bytes.length; splitAt += 1) {
			const parser = new SSEFrameParser();
			const events: QueryStreamEvent[] = [];

			for (const outcome of parser.feedBytes(bytes.slice(0, splitAt))) {
				if (outcome.type === 'event') events.push(decodeEvent(outcome.data));
			}
			for (const outcome of parser.feedBytes(bytes.slice(splitAt))) {
				if (outcome.type === 'event') events.push(decodeEvent(outcome.data));
			}
			for (const outcome of parser.finishBytes()) {
				if (outcome.type === 'event') events.push(decodeEvent(outcome.data));
			}

			expect(events).toEqual([
				{ type: 'token', payload: 'chunk' },
				{ type: 'token', payload: 'split' }
			]);
		}
	});

	it('handles multi-byte UTF-8 split across chunks', () => {
		const payload = '{"type":"token","payload":"🧠✨"}';
		const wire = `data: ${payload}\n\n`;
		const bytes = new TextEncoder().encode(wire);
		const splitAt = wire.indexOf('🧠');

		const parser = new SSEFrameParser();
		const events: QueryStreamEvent[] = [];

		for (const outcome of parser.feedBytes(bytes.slice(0, splitAt))) {
			if (outcome.type === 'event') events.push(decodeEvent(outcome.data));
		}
		for (const outcome of parser.feedBytes(bytes.slice(splitAt))) {
			if (outcome.type === 'event') events.push(decodeEvent(outcome.data));
		}
		for (const outcome of parser.finishBytes()) {
			if (outcome.type === 'event') events.push(decodeEvent(outcome.data));
		}

		expect(events).toEqual([{ type: 'token', payload: '🧠✨' }]);
	});
});
