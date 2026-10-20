<script lang="ts">
	/**
	 * What Home adds once the Get-started card is gone: "Your week", the
	 * morning's "Your brief" row, the "Confirm what I learned" row, then one
	 * memory to revisit.
	 *
	 * `/home` sits under a hard size budget (`e2e/bundle-budget.e2e.ts`), and
	 * each `import()` in the route node carries its own preload list. A
	 * second slot there for the card, or one chunk holding both components,
	 * put the node over or within a few bytes of it — the card's own
	 * dependencies (`$app/paths`, the toast) lengthen that list. So the route
	 * loads this one module, and the learned row and the card are further
	 * dynamic imports from here, their preload bookkeeping living in this
	 * chunk instead. The brief row follows the learned row's pattern.
	 */
	import { onMount } from 'svelte';
	import YourWeekStrip from './YourWeekStrip.svelte';

	let BriefRow = $state<typeof import('./BriefRow.svelte').default>();
	let LearnedRow = $state<typeof import('./LearnedRow.svelte').default>();
	let ResurfaceCard = $state<typeof import('./ResurfaceCard.svelte').default>();
	onMount(() => {
		void import('./BriefRow.svelte').then((m) => (BriefRow = m.default));
		void import('./LearnedRow.svelte').then((m) => (LearnedRow = m.default));
		void import('./ResurfaceCard.svelte').then((m) => (ResurfaceCard = m.default));
	});
</script>

<YourWeekStrip />
<BriefRow />
<LearnedRow />
<ResurfaceCard />
