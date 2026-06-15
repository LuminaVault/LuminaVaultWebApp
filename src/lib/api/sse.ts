/** Byte-level SSE frame parser — port of iOS SSEFrameParser (StreamingEndpoint.swift). */

export type SSEOutcome =
	| { type: 'pending' }
	| { type: 'event'; data: Uint8Array }
	| { type: 'done' };

export class SSEFrameParser {
	private buffer = '';
	private lineBytes: number[] = [];

	feedBytes(bytes: Iterable<number>): SSEOutcome[] {
		const outcomes: SSEOutcome[] = [];
		for (const byte of bytes) {
			if (byte === 0x0a) {
				outcomes.push(this.consumeLineBytes());
			} else {
				this.lineBytes.push(byte);
			}
		}
		return outcomes;
	}

	finishBytes(): SSEOutcome[] {
		const outcomes: SSEOutcome[] = [];
		if (this.lineBytes.length > 0) {
			outcomes.push(this.consumeLineBytes());
		}
		const flushed = this.flush();
		if (flushed.type !== 'pending') {
			outcomes.push(flushed);
		}
		return outcomes;
	}

	feedLine(line: string): SSEOutcome {
		if (line.length === 0) {
			if (this.buffer.length === 0) return { type: 'pending' };
			const payload = this.buffer;
			this.buffer = '';
			if (payload === '[DONE]') return { type: 'done' };
			return { type: 'event', data: new TextEncoder().encode(payload) };
		}

		if (line.startsWith(':')) return { type: 'pending' };

		if (line.startsWith('data:')) {
			const rest = line.slice(5);
			const chunk = rest.startsWith(' ') ? rest.slice(1) : rest;
			if (this.buffer.length > 0) this.buffer += '\n';
			this.buffer += chunk;
		}

		return { type: 'pending' };
	}

	flush(): SSEOutcome {
		if (this.buffer.length === 0) return { type: 'pending' };
		const payload = this.buffer;
		this.buffer = '';
		if (payload === '[DONE]') return { type: 'done' };
		return { type: 'event', data: new TextEncoder().encode(payload) };
	}

	private consumeLineBytes(): SSEOutcome {
		if (this.lineBytes.at(-1) === 0x0d) {
			this.lineBytes.pop();
		}
		const line = new TextDecoder().decode(new Uint8Array(this.lineBytes));
		this.lineBytes = [];
		return this.feedLine(line);
	}
}

export const DEFAULT_SSE_TIMEOUT_MS = 120_000;
