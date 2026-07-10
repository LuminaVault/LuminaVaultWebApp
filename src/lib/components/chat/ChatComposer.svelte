<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import type { ChatViewModel } from '$lib/chat/chat-view-model.svelte';
	import { Square } from '@lucide/svelte';

	let { vm }: { vm: ChatViewModel } = $props();

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter' && !event.shiftKey) {
			event.preventDefault();
			void vm.send();
		}
	}
</script>

<div class="border-border bg-background/80 border-t p-4 backdrop-blur-sm">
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
						class="border-input bg-background rounded-lg border px-2 py-1 text-foreground"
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
			class="border-input bg-background focus-visible:ring-ring/50 min-h-[4.5rem] w-full resize-y rounded-xl border px-4 py-3 text-sm outline-none focus-visible:ring-2"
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
				<Button size="sm" disabled={!vm.canSend} onclick={() => void vm.send()}>Send</Button>
			</div>
		</div>
	</div>
</div>
