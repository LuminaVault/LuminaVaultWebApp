/**
 * Recording a phrase and getting text back.
 *
 * `/v1/transcribe` wants a raw audio body in one of four container types.
 * Safari records `audio/mp4`, which is on that list and goes straight through.
 * Chrome records WebM/Opus, which is not, so the blob is decoded with the
 * browser's own `AudioContext` and rewritten as WAV before it is sent.
 */

import { parityEndpoints } from '#lib/parity/endpoints.js';
import { session } from '#lib/stores/session.svelte.js';
import { MAX_TRANSCRIBE_BYTES, downmixToMono, encodeWav, isAcceptedDirectly } from './audio';

export type TranscribeResult = { text: string };

/** Whether this browser can record at all. */
export function canRecord(): boolean {
	return (
		typeof navigator !== 'undefined' &&
		typeof navigator.mediaDevices?.getUserMedia === 'function' &&
		typeof MediaRecorder !== 'undefined'
	);
}

/**
 * Rewrites a recording to WAV unless the endpoint already accepts its type.
 *
 * Exported so the caller can send the right `Content-Type`: the body and the
 * header have to agree or the server rejects it.
 */
export async function toTranscribableAudio(
	blob: Blob
): Promise<{ body: ArrayBuffer | Blob; contentType: string }> {
	if (isAcceptedDirectly(blob.type)) {
		return { body: blob, contentType: blob.type.split(';', 1)[0]?.trim() ?? blob.type };
	}

	const context = new AudioContext();
	try {
		const decoded = await context.decodeAudioData(await blob.arrayBuffer());
		const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) =>
			decoded.getChannelData(i)
		);
		return {
			body: encodeWav(downmixToMono(channels), decoded.sampleRate),
			contentType: 'audio/wav'
		};
	} finally {
		// An AudioContext left open keeps an audio thread alive for the life of
		// the tab, and this one exists only to decode.
		void context.close();
	}
}

export async function transcribe(blob: Blob): Promise<TranscribeResult> {
	const { body, contentType } = await toTranscribableAudio(blob);

	const size = body instanceof Blob ? body.size : body.byteLength;
	if (size > MAX_TRANSCRIBE_BYTES) {
		// Said here rather than letting the server answer 413, because the user
		// can act on "too long" and cannot act on a status code.
		throw new Error('That recording is too long to transcribe. Try a shorter one.');
	}

	const response = await session.api.request<{ text: string }>(parityEndpoints.voice.transcribe(), {
		method: 'POST',
		rawBody: body,
		headers: { 'Content-Type': contentType }
	});

	return { text: response.text ?? '' };
}

/**
 * Records until the returned `stop` is called.
 *
 * The microphone track is stopped on the way out — a live track leaves the
 * browser's recording indicator on, which reads as the page still listening.
 */
export async function startRecording(): Promise<{ stop: () => Promise<Blob> }> {
	const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
	const { pickRecorderMimeType } = await import('./audio');
	const mimeType = pickRecorderMimeType();
	const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
	const chunks: Blob[] = [];

	recorder.addEventListener('dataavailable', (event) => {
		if (event.data.size > 0) chunks.push(event.data);
	});
	recorder.start();

	return {
		stop: () =>
			new Promise<Blob>((resolve) => {
				recorder.addEventListener(
					'stop',
					() => {
						for (const track of stream.getTracks()) track.stop();
						resolve(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
					},
					{ once: true }
				);
				recorder.stop();
			})
	};
}
