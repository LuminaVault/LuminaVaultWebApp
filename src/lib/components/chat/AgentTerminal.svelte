<script lang="ts">
	import type { TerminalEntry } from '#lib/chat/terminal-transcript.js';
	import { ChevronDown, ChevronRight, Copy, SquareTerminal } from '@lucide/svelte';

	let { entries, running }: { entries: readonly TerminalEntry[]; running: boolean } = $props();

	let open = $state(false);
	let userToggled = $state(false);
	let scroller = $state<HTMLDivElement | null>(null);
	let pinned = $state(true);
	let copied = $state(false);

	const commandCount = $derived(entries.filter((entry) => entry.kind === 'command').length);

	// Opens itself once, the first time a command appears, unless the reader
	// already chose. Opening is not navigation or focus: it is this block, in
	// place, showing what the agent is already doing on the page.
	$effect(() => {
		if (!userToggled && entries.length > 0) open = true;
	});

	// Follow the output while the reader is at the bottom; leave them alone
	// once they scroll up to read something.
	$effect(() => {
		void entries;
		if (open && pinned && scroller) scroller.scrollTop = scroller.scrollHeight;
	});

	function onScroll() {
		if (!scroller) return;
		pinned = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 24;
	}

	function asText(): string {
		return entries
			.map((entry) =>
				entry.kind === 'command'
					? `$ ${entry.command}\n${entry.output ?? ''}`
					: `[${entry.processId}]\n${entry.output}`
			)
			.join('\n');
	}

	async function copy() {
		try {
			await navigator.clipboard.writeText(asText());
			copied = true;
			setTimeout(() => (copied = false), 1500);
		} catch {
			// Clipboard refused; the text stays selectable.
		}
	}
</script>

<!-- Read-only by construction: there is no input, and nothing here can reach
     a shell. It renders what the run feed already carries. -->
{#if entries.length > 0}
	<section class="border-border/60 overflow-hidden rounded-lg border" aria-label="Agent terminal">
		<div class="bg-muted/30 flex items-center gap-2 px-3 py-1.5 text-xs">
			<button
				type="button"
				class="text-muted-foreground hover:text-foreground flex items-center gap-1.5"
				aria-expanded={open}
				onclick={() => {
					open = !open;
					userToggled = true;
				}}
			>
				{#if open}
					<ChevronDown class="size-3" aria-hidden="true" />
				{:else}
					<ChevronRight class="size-3" aria-hidden="true" />
				{/if}
				<SquareTerminal class="size-3.5" aria-hidden="true" />
				<span class="font-medium">Terminal</span>
				<span class="tabular-nums">
					· {commandCount}
					{commandCount === 1 ? 'command' : 'commands'}
				</span>
				{#if running}<span class="sr-only">, still running</span>{/if}
			</button>
			<button
				type="button"
				class="text-muted-foreground hover:text-foreground ml-auto flex items-center gap-1"
				onclick={copy}
				aria-label="Copy terminal output"
			>
				<Copy class="size-3" aria-hidden="true" />
				<span aria-live="polite">{copied ? 'Copied' : ''}</span>
			</button>
		</div>

		{#if open}
			<div
				bind:this={scroller}
				onscroll={onScroll}
				class="max-h-80 overflow-y-auto bg-neutral-950 px-3 py-2 font-mono text-[0.72rem] leading-relaxed text-neutral-100"
				role="log"
				aria-live="off"
			>
				{#each entries as entry (`${entry.kind}:${entry.id}`)}
					{#if entry.kind === 'command'}
						<div class="mb-2">
							<p class="whitespace-pre-wrap break-all">
								<span class="text-emerald-400 select-none"
									>$
								</span>{entry.command}{#if entry.background}<span class="text-neutral-400">
										&amp;</span
									>{/if}
							</p>
							{#if entry.output === null}
								<p class="text-neutral-400">…</p>
							{:else}
								{#if entry.outputTruncated}
									<p class="text-neutral-400 italic">… earlier output trimmed</p>
								{/if}
								{#if entry.output}
									<pre class="whitespace-pre-wrap break-all">{entry.output}</pre>
								{/if}
								{#if entry.exitCode !== null && entry.exitCode !== 0}
									<p class="text-red-400">exit {entry.exitCode}</p>
								{:else if entry.failed}
									<p class="text-red-400">failed</p>
								{/if}
							{/if}
						</div>
					{:else}
						<div class="mb-2 border-l border-neutral-600 pl-2">
							<p class="text-neutral-400 select-none">background · {entry.processId}</p>
							<pre class="whitespace-pre-wrap break-all">{entry.output}</pre>
							{#if entry.truncated}
								<p class="text-neutral-400 italic">… output stopped at the run's limit</p>
							{/if}
						</div>
					{/if}
				{/each}
			</div>
		{/if}
	</section>
{/if}
