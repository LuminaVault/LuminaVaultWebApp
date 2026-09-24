<script lang="ts">
	import type { ToolTrailItem } from '#lib/chat/tool-trail.js';
	import { Hand } from '@lucide/svelte';

	let {
		item,
		onRespond
	}: { item: ToolTrailItem; onRespond: (choice: string) => void | Promise<void> } = $props();

	let busy = $state(false);

	// The wire vocabulary Hermes offers. Deny is separated visually because
	// it is the one that cannot be taken back by waiting.
	const allow = [
		{ choice: 'once', label: 'Allow once' },
		{ choice: 'session', label: 'Allow this session' }
	];

	async function respond(choice: string) {
		if (busy) return;
		busy = true;
		try {
			await onRespond(choice);
		} finally {
			busy = false;
		}
	}
</script>

<section
	class="border-primary/40 bg-primary/5 rounded-xl border px-3 py-2.5"
	aria-label="Waiting for your approval"
>
	<div class="flex items-start gap-2.5">
		<Hand class="text-primary mt-0.5 size-4 shrink-0" aria-hidden="true" />
		<div class="min-w-0 flex-1">
			<p class="text-xs font-medium">{item.title}</p>
			{#if item.detail}
				<p class="text-muted-foreground mt-0.5 break-all font-mono text-[0.7rem]">
					{item.detail}
				</p>
			{/if}
		</div>
	</div>
	<div class="mt-2.5 flex flex-wrap gap-2">
		{#each allow as option (option.choice)}
			<button
				type="button"
				class="bg-primary text-primary-foreground rounded-lg px-2.5 py-1 text-xs disabled:opacity-50"
				disabled={busy}
				onclick={() => respond(option.choice)}
			>
				{option.label}
			</button>
		{/each}
		<button
			type="button"
			class="border-border text-muted-foreground hover:text-foreground rounded-lg border px-2.5 py-1 text-xs disabled:opacity-50"
			disabled={busy}
			onclick={() => respond('deny')}
		>
			Deny
		</button>
	</div>
</section>
