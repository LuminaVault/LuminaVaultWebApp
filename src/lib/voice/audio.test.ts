/**
 * The WAV rewrite that makes a browser recording acceptable to `/v1/transcribe`.
 *
 * This is the one piece of voice input that is pure computation, and the one
 * that fails silently if it is wrong: a malformed header does not throw, it
 * produces a file the server rejects or transcribes as noise. So the header is
 * asserted byte by byte against the format, not just checked for length.
 */

import { describe, expect, it } from 'vitest';
import { downmixToMono, encodeWav, isAcceptedDirectly, pickRecorderMimeType } from './audio';

function ascii(view: DataView, offset: number, length: number): string {
	return Array.from({ length }, (_, i) => String.fromCharCode(view.getUint8(offset + i))).join('');
}

describe('encodeWav', () => {
	it('writes a RIFF/WAVE header the format actually specifies', () => {
		const view = new DataView(encodeWav(new Float32Array([0, 0, 0, 0]), 24_000));

		expect(ascii(view, 0, 4)).toBe('RIFF');
		expect(ascii(view, 8, 4)).toBe('WAVE');
		expect(ascii(view, 12, 4)).toBe('fmt ');
		expect(ascii(view, 36, 4)).toBe('data');
		expect(view.getUint16(20, true), 'format should be PCM').toBe(1);
		expect(view.getUint16(22, true), 'mono').toBe(1);
		expect(view.getUint32(24, true), 'sample rate').toBe(24_000);
		expect(view.getUint16(34, true), 'bits per sample').toBe(16);
	});

	it('declares sizes that match the bytes it actually wrote', () => {
		const samples = new Float32Array(100);
		const buffer = encodeWav(samples, 16_000);
		const view = new DataView(buffer);

		expect(buffer.byteLength).toBe(44 + 200);
		// A RIFF size that disagrees with the file is the classic way to get a
		// player or a transcriber to read past the end.
		expect(view.getUint32(4, true)).toBe(36 + 200);
		expect(view.getUint32(40, true)).toBe(200);
		expect(view.getUint32(28, true), 'byte rate').toBe(16_000 * 2);
	});

	it('clamps rather than wrapping, so a hot sample is not heard as a click', () => {
		const view = new DataView(encodeWav(new Float32Array([2, -2]), 8000));

		expect(view.getInt16(44, true)).toBe(32767);
		expect(view.getInt16(46, true)).toBe(-32768);
	});

	it('round-trips the extremes and silence', () => {
		const view = new DataView(encodeWav(new Float32Array([0, 1, -1]), 8000));

		expect(view.getInt16(44, true)).toBe(0);
		expect(view.getInt16(46, true)).toBe(32767);
		expect(view.getInt16(48, true)).toBe(-32768);
	});

	it('handles an empty recording without producing a broken file', () => {
		const buffer = encodeWav(new Float32Array(0), 24_000);
		expect(buffer.byteLength).toBe(44);
		expect(new DataView(buffer).getUint32(40, true)).toBe(0);
	});
});

describe('downmixToMono', () => {
	it('averages channels rather than dropping one', () => {
		// Taking channel 0 would lose a voice recorded only on the right.
		const mono = downmixToMono([new Float32Array([0, 0]), new Float32Array([1, -1])]);
		expect(Array.from(mono)).toEqual([0.5, -0.5]);
	});

	it('passes mono through untouched', () => {
		const source = new Float32Array([0.25, -0.25]);
		expect(downmixToMono([source])).toBe(source);
	});

	it('survives having no channels at all', () => {
		expect(downmixToMono([]).length).toBe(0);
	});
});

describe('pickRecorderMimeType', () => {
	it('prefers mp4, which the endpoint takes without a rewrite', () => {
		expect(pickRecorderMimeType(() => true)).toBe('audio/mp4');
	});

	it('falls back to opus when mp4 recording is unavailable', () => {
		expect(pickRecorderMimeType((type) => type.includes('webm'))).toBe('audio/webm;codecs=opus');
	});

	it('returns undefined rather than guessing when nothing is supported', () => {
		// The caller then lets the browser choose its own default instead of
		// refusing to record at all.
		expect(pickRecorderMimeType(() => false)).toBeUndefined();
	});

	it('treats a throwing isTypeSupported as unsupported', () => {
		expect(
			pickRecorderMimeType(() => {
				throw new Error('not implemented');
			})
		).toBeUndefined();
	});
});

describe('isAcceptedDirectly', () => {
	it('accepts what the endpoint documents, codec parameters and all', () => {
		expect(isAcceptedDirectly('audio/mp4')).toBe(true);
		expect(isAcceptedDirectly('audio/mp4;codecs=mp4a.40.2')).toBe(true);
		expect(isAcceptedDirectly('AUDIO/WAV')).toBe(true);
	});

	it('rejects what Chrome records by default', () => {
		expect(isAcceptedDirectly('audio/webm;codecs=opus')).toBe(false);
		expect(isAcceptedDirectly('audio/ogg')).toBe(false);
	});
});
