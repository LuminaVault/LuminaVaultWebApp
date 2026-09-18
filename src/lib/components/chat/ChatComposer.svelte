<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import VoiceInputButton from './VoiceInputButton.svelte';
	import type { ChatViewModel } from '$lib/chat/chat-view-model.svelte';
	import { springPresets } from '$lib/motion';
	import { Spring } from 'svelte/motion';
	import { Square } from '@lucide/svelte';

	let { vm }: { vm: ChatViewModel } = $props();

	const sendSpring = new Spring(1, springPresets.snappy);

	$effect(() => {
		sendSpring.set(vm.canSend ? 1 : 0.94);
	});

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter' && !event.shiftKey) {
			event.preventDefault();
			void vm.send();
		}
	}
</script>

<!-- `data-guide` anchors the guided-start spotlight for step `ask`
     (docs/guided-start.md). -->
<div
	class="lv-composer-strip sticky bottom-0 z-30 -mx-4 px-4 py-4 pb-[calc(4.25rem+env(safe-area-inset-bottom))] md:static md:mx-0 md:px-0 md:pb-4"
	data-guide="chat"
>
	<div class="mx-auto flex max-w-3xl flex-col gap-2">
		<div class="flex flex-wrap items-center gap-3 text-xs">
			<label class="flex items-center gap-2 font-medium">
				<input
					type="checkbox"
					class="accent-primary size-4"
					bind:checked={vm.multiModelEnabled}
					disabled={vm.isStreaming}
				/>
				Multi-Model
			</label>
			{#if vm.multiModelEnabled}
				<label class="text-muted-foreground flex items-center gap-2">
					Strategy
					<select
						class="border-input bg-background/60 rounded-lg border px-2 py-1 text-foreground backdrop-blur-sm"
						bind:value={vm.multiModelStrategy}
						disabled={vm.isStreaming}
					>
						<option value="auto">Auto</option>
						<option value="bestOfN">Best of N</option>
						<option value="debate">Debate</option>
						<option value="consensus">Consensus</option>
						<option value="specialist">Specialists</option>
					</select>
				</label>
			{/if}
		</div>
		<textarea
			class="lv-composer-field focus-visible:ring-ring/50 min-h-[4.5rem] w-full resize-y px-4 py-3 text-sm outline-none focus-visible:ring-2"
			placeholder="Ask Lumina anything…"
			bind:value={vm.composer}
			disabled={vm.isStreaming}
			onkeydown={handleKeydown}></textarea>
		<div class="flex items-center justify-between gap-2">
			<p class="text-muted-foreground text-xs">Enter to send · Shift+Enter for newline</p>
			<div class="flex gap-2">
				{#if vm.isStreaming}
					<Button variant="outline" size="sm" class="gap-1" onclick={() => vm.cancelStream()}>
						<Square class="size-3.5" />
						Stop
					</Button>
				{/if}
				<div
					style:transform="scale({sendSpring.current})"
					class={vm.canSend && !vm.isStreaming ? 'lv-composer-send-pulse rounded-md' : 'rounded-md'}
				>
					<VoiceInputButton
						disabled={vm.isStreaming}
						onTranscript={(text) => {
							// Appended, not replaced: dictation is usually added to
							// something already half-typed.
							vm.composer = vm.composer ? `${vm.composer.trimEnd()} ${text}` : text;
						}}
					/>
					<Button size="sm" disabled={!vm.canSend} onclick={() => void vm.send()}>Send</Button>
				</div>
			</div>
		</div>
	</div>
</div>
