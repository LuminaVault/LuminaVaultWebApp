<script lang="ts">
	/**
	 * "Confirm what I learned", with how many are new: one link on Home to the digest on
	 * `/today?learned=1`, shown only when something is waiting.
	 *
	 * Lazy-loaded from `HomeExtras` for `/home`'s size budget
	 * (`e2e/bundle-budget.e2e.ts`). It reads only the count, so it imports
	 * neither the digest state nor the toast. Renders nothing while loading,
	 * when nothing is waiting and when the request fails — Home is not the
	 * place to explain a digest outage.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { ChevronRight } from '@lucide/svelte';
	import { learnedCount, LEARNED_PARAM, type LearnedDigest } from '#lib/learned/learned.js';
	import { parityEndpoints } from '#lib/parity/endpoints.js';
	import { session } from '#lib/stores/session.svelte.js';

	let count = $state(0);

	onMount(() => {
		session.api
			.request<LearnedDigest>(parityEndpoints.learned())
			.then((digest) => (count = learnedCount(digest)))
			.catch(() => {});
	});
</script>

{#if count > 0}
	<a
		href={resolve(`today?${LEARNED_PARAM}=1`)}
		class="lv-glass-card hover:border-primary/40 focus-visible:ring-ring flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
	>
		<span class="flex flex-wrap gap-x-2">
			<span class="font-medium">Confirm what I learned</span>
			<span class="text-muted-foreground">{count} new</span>
		</span>
		<ChevronRight class="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
	</a>
{/if}
