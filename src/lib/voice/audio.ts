/**
 * Turning what a browser records into something `/v1/transcribe` accepts.
 *
 * The endpoint takes `audio/m4a`, `audio/mp4`, `audio/wav` or `audio/mpeg`.
 * Chrome's `MediaRecorder` produces `audio/webm;codecs=opus`, which is on none
 * of those lists, so a recording cannot simply be posted as-is. Rather than
 * pull in an encoder, the recording is decoded to PCM with the browser's own
 * `AudioContext` and rewritten as a WAV — a 44-byte header and 16-bit samples.
 *
 * WAV is uncompressed, so the 10 MB body cap the endpoint enforces is reached
 * in roughly three and a half minutes of mono 24 kHz audio. `MAX_TRANSCRIBE_BYTES`
 * is checked before sending so a long recording fails with something the user
 * can act on rather than a 413.
 */

/** The endpoint's documented cap. */
export const MAX_TRANSCRIBE_BYTES = 10 * 1024 * 1024;

/**
 * Mono is what speech recognition wants, and it halves the bytes. Averaging
 * the channels rather than taking the first keeps a recording usable when a
 * device happens to put the voice on the right channel only.
 */
export function downmixToMono(channels: Float32Array[]): Float32Array {
	if (channels.length === 0) return new Float32Array(0);
	if (channels.length === 1) return channels[0];

	const length = channels[0].length;
	const mono = new Float32Array(length);
	for (let i = 0; i < length; i += 1) {
		let sum = 0;
		for (const channel of channels) sum += channel[i] ?? 0;
		mono[i] = sum / channels.length;
	}
	return mono;
}

/** 16-bit mono PCM in a WAV container. */
export function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
	const bytesPerSample = 2;
	const dataBytes = samples.length * bytesPerSample;
	const buffer = new ArrayBuffer(44 + dataBytes);
	const view = new DataView(buffer);

	writeAscii(view, 0, 'RIFF');
	view.setUint32(4, 36 + dataBytes, true);
	writeAscii(view, 8, 'WAVE');
	writeAscii(view, 12, 'fmt ');
	view.setUint32(16, 16, true); // PCM header length
	view.setUint16(20, 1, true); // format: PCM
	view.setUint16(22, 1, true); // channels: mono
	view.setUint32(24, sampleRate, true);
	view.setUint32(28, sampleRate * bytesPerSample, true); // byte rate
	view.setUint16(32, bytesPerSample, true); // block align
	view.setUint16(34, 8 * bytesPerSample, true); // bits per sample
	writeAscii(view, 36, 'data');
	view.setUint32(40, dataBytes, true);

	let offset = 44;
	for (let i = 0; i < samples.length; i += 1, offset += bytesPerSample) {
		// Clamp before scaling: a sample above 1 would otherwise wrap to a loud
		// negative value, which is heard as a click.
		const clamped = Math.max(-1, Math.min(1, samples[i] ?? 0));
		view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
	}

	return buffer;
}

/**
 * The best container this browser will record into.
 *
 * Returns undefined when none of the candidates are supported, which lets the
 * caller fall back to the browser's own default rather than refusing to record.
 */
export function pickRecorderMimeType(
	isSupported: (type: string) => boolean = (type) =>
		typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)
): string | undefined {
	// mp4 first: Safari records it natively and the endpoint accepts it as-is,
	// so that path skips the decode-and-rewrite entirely.
	const candidates = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
	return candidates.find((type) => {
		try {
			return isSupported(type);
		} catch {
			return false;
		}
	});
}

/** Whether a recording can be posted without being rewritten. */
export function isAcceptedDirectly(mimeType: string): boolean {
	const base = mimeType.split(';', 1)[0]?.trim().toLowerCase() ?? '';
	return ['audio/m4a', 'audio/mp4', 'audio/wav', 'audio/mpeg'].includes(base);
}

function writeAscii(view: DataView, offset: number, value: string): void {
	for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
}
