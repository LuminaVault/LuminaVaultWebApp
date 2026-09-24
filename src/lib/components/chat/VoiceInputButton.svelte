<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { canRecord, startRecording, transcribe } from '#lib/voice/transcribe.js';
	import { toast } from 'svelte-sonner';
	import { Mic, Square } from '@lucide/svelte';

	/** Called with the transcript so the composer decides where it goes. */
	let {
		onTranscript,
		onRecordingChange,
		disabled = false
	}: {
		onTranscript: (text: string) => void;
		/** Told when capture starts and stops, so the chat can show Hermie
		 *  listening while the microphone is open. */
		onRecordingChange?: (recording: boolean) => void;
		disabled?: boolean;
	} = $props();

	let recording = $state(false);
	let working = $state(false);
	let stopper: (() => Promise<Blob>) | null = null;

	// Hidden rather than shown-and-broken where the browser cannot record. A
	// button that always fails is worse than no button.
	const supported = canRecord();

	async function start() {
		try {
			const session = await startRecording();
			stopper = session.stop;
			recording = true;
			onRecordingChange?.(true);
		} catch {
			// Denying the microphone is a choice, not an error worth a stack trace.
			toast.error('Microphone unavailable. Check the site permission and try again.');
		}
	}

	async function stop() {
		const stopRecording = stopper;
		if (!stopRecording) return;
		recording = false;
		onRecordingChange?.(false);
		stopper = null;
		working = true;
		try {
			const audio = await stopRecording();
			const { text } = await transcribe(audio);
			if (text.trim()) onTranscript(text.trim());
			else toast.message('Nothing was picked up.');
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : 'Could not transcribe that.');
		} finally {
			working = false;
		}
	}
</script>

{#if supported}
	<Button
		variant={recording ? 'destructive' : 'outline'}
		size="sm"
		class="gap-1"
		disabled={disabled || working}
		aria-label={recording ? 'Stop recording' : 'Record a message'}
		aria-pressed={recording}
		onclick={() => void (recording ? stop() : start())}
	>
		{#if recording}
			<Square class="size-3.5" />
			Stop
		{:else}
			<Mic class="size-3.5" />
			{working ? 'Transcribing…' : 'Speak'}
		{/if}
	</Button>
{/if}
