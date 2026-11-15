<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import VoiceInputButton from './VoiceInputButton.svelte';
	import { readAttachments, linkAttachment } from '#lib/chat/attachments.js';
	import { Paperclip, X } from '@lucide/svelte';
	import { toast } from 'svelte-sonner';
	import type { ChatViewModel } from '#lib/chat/chat-view-model.svelte.js';
	import { shouldReduceMotion, springPresets } from '#lib/motion.js';
	import { Spring } from 'svelte/motion';
	import { Square } from '@lucide/svelte';
	import { SHIPPED } from '#lib/shipped-features.js';

	let { vm }: { vm: ChatViewModel } = $props();

	const sendSpring = new Spring(1, springPresets.snappy);

	$effect(() => {
		// `Spring` animates whatever it is told to, so the gate has to be here:
		// the button still reaches 0.94, it just arrives without travelling.
		sendSpring.set(vm.canSend ? 1 : 0.94, { instant: shouldReduceMotion() });
	});

	let textarea = $state<HTMLTextAreaElement | null>(null);

	// Hermie "listens" while the composer has focus. Focus and blur events
	// alone leave that stuck on: disabling the textarea for a turn does not
	// reliably fire `blur`, and neither does unmounting it — and the view
	// model outlives this component, kept by the open tabs. So re-read the
	// real focus whenever a turn starts or ends, and drop it on unmount.
	//
	// `current` is captured because the conversation page swaps `vm` under a
	// mounted composer when the tab changes, and the cleanup must clear the
	// view model it set, not the one that replaced it.
	$effect(() => {
		const current = vm;
		void current.isStreaming;
		current.composerFocused = textarea !== null && document.activeElement === textarea;
		return () => {
			current.composerFocused = false;
			current.voiceCapturing = false;
		};
	});

	let dragging = $state(false);
	let fileInput = $state<HTMLInputElement | null>(null);

	async function addFiles(files: readonly File[]) {
		if (files.length === 0) return;
		const { attachments, rejected } = await readAttachments(files);
		vm.stagedAttachments = [...vm.stagedAttachments, ...attachments];
		// Say what was skipped rather than dropping it silently — the user
		// watched the file land on the composer and will assume it attached.
		for (const item of rejected) {
			toast.error(`${item.name} was not attached`, { description: item.reason });
		}
	}

	function handleDrop(event: DragEvent) {
		event.preventDefault();
		dragging = false;
		const transfer = event.dataTransfer;
		if (!transfer) return;
		const files = Array.from(transfer.files ?? []);
		if (files.length > 0) {
			void addFiles(files);
			return;
		}
		// A dragged link has no file behind it, only a URL.
		const url = transfer.getData('text/uri-list') || transfer.getData('text/plain');
		if (url && /^https?:\/\//i.test(url.trim())) {
			vm.stagedAttachments = [...vm.stagedAttachments, linkAttachment(url.trim())];
		}
	}

	function handlePaste(event: ClipboardEvent) {
		const files = Array.from(event.clipboardData?.files ?? []);
		// Only intercept when there are files. Pasting text must stay text.
		if (files.length === 0) return;
		event.preventDefault();
		void addFiles(files);
	}

	function removeAttachment(index: number) {
		vm.stagedAttachments = vm.stagedAttachments.filter((_, i) => i !== index);
	}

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
	class="lv-composer-strip sticky bottom-0 z-30 px-4 py-4 pb-[calc(4.25rem+env(safe-area-inset-bottom))] md:static md:px-6 md:pb-4"
	data-guide="chat"
>
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="mx-auto flex max-w-3xl flex-col gap-2"
		ondragover={(event) => {
			event.preventDefault();
			dragging = true;
		}}
		ondragleave={() => (dragging = false)}
		ondrop={handleDrop}
	>
		{#if dragging}
			<p
				class="border-primary/50 text-muted-foreground rounded-xl border border-dashed px-3 py-2 text-center text-xs"
			>
				Drop a text file or a link to attach it
			</p>
		{/if}

		{#if vm.stagedAttachments.length > 0}
			<ul class="flex flex-wrap gap-2">
				{#each vm.stagedAttachments as attachment, index (`${attachment.name}-${index}`)}
					<li
						class="border-border/60 bg-muted/40 flex items-center gap-1.5 rounded-full border py-1 pl-2.5 pr-1.5 text-xs"
					>
						<span class="max-w-40 truncate">{attachment.name}</span>
						<button
							type="button"
							class="text-muted-foreground hover:text-foreground"
							aria-label={`Remove ${attachment.name}`}
							onclick={() => removeAttachment(index)}
						>
							<X class="size-3" aria-hidden="true" />
						</button>
					</li>
				{/each}
			</ul>
		{/if}

		{#if SHIPPED.multiModelAnswers}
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
		{/if}
		<textarea
			bind:this={textarea}
			class="bg-muse-pill text-muse-text placeholder:text-muse-text-secondary focus-visible:ring-ring/50 min-h-[4.5rem] w-full resize-y rounded-3xl px-4 py-3 text-[15px] leading-normal outline-none focus-visible:ring-2"
			placeholder="Ask Lumina anything…"
			bind:value={vm.composer}
			disabled={vm.isStreaming}
			onkeydown={handleKeydown}
			onpaste={handlePaste}
			onfocus={() => (vm.composerFocused = true)}
			onblur={() => (vm.composerFocused = false)}></textarea>
		<div class="flex items-center justify-between gap-2">
			<p class="text-muted-foreground text-xs">Enter to send · Shift+Enter for newline</p>
			<div class="flex items-center gap-2">
				<input
					bind:this={fileInput}
					type="file"
					multiple
					class="hidden"
					onchange={(event) => {
						const input = event.currentTarget;
						void addFiles(Array.from(input.files ?? []));
						input.value = '';
					}}
				/>
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label="Attach a file"
					disabled={vm.isStreaming}
					onclick={() => fileInput?.click()}
				>
					<Paperclip class="size-4" />
				</Button>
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
						onRecordingChange={(recording) => (vm.voiceCapturing = recording)}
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
