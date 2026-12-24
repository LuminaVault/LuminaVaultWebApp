<script lang="ts">
	/**
	 * The one thing to do on Home: learn what was captured but not read yet.
	 * Renders nothing when there is nothing to learn, or when the count is
	 * unknown.
	 */
	import { Button } from '#lib/components/ui/button/index.js';
	import type { HomeGlance } from '#lib/home/home-glance.svelte.js';

	let {
		glance,
		onsynced

		/**
		 * A compile that came back without an error. Guided step 2 uses it to
		 * ask the server sooner whether it latched `firstKBCompileCompleted`;
		 * it is a hint about timing, never a claim that the step is done.
		 */
	}: { glance: HomeGlance; onsynced?: () => void } = $props();

	async function syncAndLearn(): Promise<void> {
		await glance.syncAndLearn();
		// `syncAndLearn` swallows its own failure and reports it on the button,
		// so the flag is the only way to tell a compile that ran from one that
		// did not.
		if (!glance.syncFailed) onsynced?.();
	}
</script>

{#if glance.unlearned > 0}
	<div class="flex items-center justify-between gap-3">
		<p class="text-xs text-muted-foreground">
			{glance.unlearned}
			{glance.unlearned === 1 ? 'capture' : 'captures'} not learned yet
		</p>
		<!-- The row deliberately stays put when a compile fails, so the
		     button is the only place that can say so. Disappearing is
		     what success looks like. -->
		<!-- `data-guide` anchors the guided-start spotlight for step
		     `sync_learn` (docs/guided-start.md). -->
		<Button
			variant="outline"
			size="sm"
			disabled={glance.syncing}
			onclick={() => void syncAndLearn()}
			data-guide="sync"
		>
			{glance.syncFailed ? "Couldn't sync — retry" : 'Sync & Learn'}
		</Button>
	</div>
{/if}
