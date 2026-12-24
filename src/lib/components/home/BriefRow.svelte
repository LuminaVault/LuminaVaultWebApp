<script lang="ts">
	/**
	 * "Your brief · N cards": one link on Home to `/today/brief`, in the
	 * morning only — the brief is for starting the day, and after noon it is
	 * still one tab away on Today.
	 *
	 * Lazy-loaded from `HomeExtras` for `/home`'s size budget
	 * (`e2e/bundle-budget.e2e.ts`). It reads only the count, so it imports
	 * neither the brief state nor the toast. Renders nothing after noon,
	 * while loading, when there is no brief today and when the request fails.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { ChevronRight } from '@lucide/svelte';
	import { cardCountLabel, fetchBrief, isMorning } from '#lib/brief/brief.js';
	import { session } from '#lib/stores/session.svelte.js';

	let count = $state<number | null>(null);

	onMount(() => {
		if (!isMorning()) return;
		fetchBrief(session.api)
			.then((brief) => (count = brief ? brief.cards.length : null))
			.catch(() => {});
	});
</script>

{#if count !== null && count > 0}
	<a
		href={resolve('today/brief')}
		class="lv-glass-card hover:border-primary/40 focus-visible:ring-ring flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
	>
		<span class="flex flex-wrap gap-x-2">
			<span class="font-medium">Your brief</span>
			<span class="text-muted-foreground">{cardCountLabel(count)}</span>
		</span>
		<ChevronRight class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
	</a>
{/if}
