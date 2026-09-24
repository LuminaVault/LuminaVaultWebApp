<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import { speak, stopSpeaking } from '#lib/voice/speak.js';
	import { toast } from 'svelte-sonner';
	import { Square, Volume2 } from '@lucide/svelte';

	let { text }: { text: string } = $props();

	let state = $state<'idle' | 'loading' | 'playing'>('idle');

	async function play() {
		state = 'loading';
		try {
			// `speak` resolves when playback finishes, so the button reflects the
			// whole life of the audio rather than just the request.
			const playing = speak(text);
			state = 'playing';
			await playing;
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : 'Could not read that out.');
		} finally {
			state = 'idle';
		}
	}

	function stop() {
		stopSpeaking();
		state = 'idle';
	}
</script>

<Button
	variant="ghost"
	size="sm"
	class="gap-1 self-start"
	disabled={state === 'loading' || text.trim().length === 0}
	aria-label={state === 'playing' ? 'Stop reading' : 'Read this out loud'}
	onclick={() => void (state === 'playing' ? stop() : play())}
>
	{#if state === 'playing'}
		<Square class="size-3.5" />
		Stop
	{:else}
		<Volume2 class="size-3.5" />
		{state === 'loading' ? 'Loading…' : 'Listen'}
	{/if}
</Button>
