/**
 * Reading an answer back out loud.
 *
 * `POST /v1/tts` takes text and returns `audio/mpeg`, so this is a blob and an
 * `<audio>` element rather than the Web Speech API — the voice is the server's,
 * which is what makes it sound like Lumina rather than like whatever voice the
 * operating system happens to ship.
 *
 * One player at a time, globally: two answers talking over each other is worse
 * than either alone, and a page with several assistant messages makes that easy
 * to trigger.
 */

import { parityEndpoints } from '#lib/parity/endpoints.js';
import { session } from '#lib/stores/session.svelte.js';

let current: { audio: HTMLAudioElement; url: string } | null = null;

/** Stops whatever is playing and releases its object URL. */
export function stopSpeaking(): void {
	if (!current) return;
	current.audio.pause();
	// Without this the blob stays in memory for the life of the document.
	URL.revokeObjectURL(current.url);
	current = null;
}

/**
 * Speaks `text`, resolving when playback finishes.
 *
 * Rejects if the request fails; a caller that cannot play should say so rather
 * than leaving a button stuck in a loading state.
 */
export async function speak(text: string): Promise<void> {
	stopSpeaking();

	const trimmed = text.trim();
	if (!trimmed) return;

	const blob = await session.api.requestBlob(parityEndpoints.voice.tts(), {
		method: 'POST',
		body: { text: trimmed, format: 'mp3' }
	});

	const url = URL.createObjectURL(blob);
	const audio = new Audio(url);
	current = { audio, url };

	try {
		await new Promise<void>((resolve, reject) => {
			audio.addEventListener('ended', () => resolve(), { once: true });
			audio.addEventListener('error', () => reject(new Error('That audio could not be played.')), {
				once: true
			});
			// A rejected play() is usually the browser's autoplay policy, which is
			// a real failure the caller should surface rather than hang on.
			audio.play().catch(reject);
		});
	} finally {
		// Only clear if this call is still the current one — a second speak()
		// during playback has already replaced it.
		if (current?.audio === audio) stopSpeaking();
		else URL.revokeObjectURL(url);
	}
}
