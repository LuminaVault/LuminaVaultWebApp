<script lang="ts">
	import { resolveRoute } from '#lib/navigation/resolve-route.js';
	import { connection, shellActivity } from '#lib/shell/status.svelte.js';
	import { CloudOff, Loader2 } from '@lucide/svelte';

	// It reports live state, so a screen reader should hear it change without
	// being dragged there. `polite`, not `assertive`: a run finishing is worth
	// knowing, not worth interrupting a sentence for.
	const runCount = $derived(shellActivity.runs.length);
	const hasSomethingToSay = $derived(!connection.online || runCount > 0);

	// Seed and subscribe together, so the teardown that detaches the listeners
	// lives beside the thing that attached them. On mount the browser's current
	// answer is the truth; after that the events are.
	$effect(() => {
		connection.sync(navigator.onLine);
		return connection.listen(window);
	});
</script>

<!--
	Shown only when there is something true to report.

	A bar that reserves a strip of the shell to say "Online" forever is chrome
	that costs space and carries no information. This floats over the corner
	instead, and is absent the rest of the time — so its presence is itself the
	signal. Hidden below `md`, where the mobile dock owns the bottom edge.
-->
{#if hasSomethingToSay}
	<div
		class="pointer-events-none fixed bottom-3 left-3 z-40 hidden md:block"
		role="status"
		aria-live="polite"
	>
		<div
			class="border-border/70 bg-background/85 pointer-events-auto flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs shadow-lg backdrop-blur-md"
		>
			{#if !connection.online}
				<CloudOff class="text-warning size-3.5 shrink-0" aria-hidden="true" />
				<span class="text-warning">Offline — changes will not save</span>
			{/if}

			{#if !connection.online && runCount > 0}
				<span class="bg-border h-3 w-px shrink-0" aria-hidden="true"></span>
			{/if}

			{#if runCount > 0}
				<Loader2
					class="text-primary size-3.5 shrink-0 motion-safe:animate-spin"
					aria-hidden="true"
				/>
				<!-- The point of this bar: the run keeps going after you leave the
				     chat, and this is the way back to it. -->
				<a
					href={resolveRoute('/chat')}
					class="text-foreground hover:text-primary transition-colors"
				>
					{runCount === 1 ? 'Agent working' : `${runCount} agents working`}
				</a>
			{/if}
		</div>
	</div>
{/if}
