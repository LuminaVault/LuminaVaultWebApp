<script lang="ts">
	// Every package you have submitted and how review went, including the
	// validation issues that block a submission.
	import { resolve } from '$app/paths';
	import { publisherStore } from '#lib/marketplace/publisher-store.svelte.js';

	const store = publisherStore;
</script>

{#if store.loading}
	<div class="border-border bg-card/45 h-56 animate-pulse rounded-2xl border"></div>
{:else if store.submissions.length === 0}
	<div class="border-border bg-card/45 rounded-2xl border p-10 text-center">
		<h3 class="font-semibold">Nothing submitted yet</h3>
		<p class="text-muted-foreground mt-1 text-sm">
			{#if store.isVerified}
				<a href={resolve('marketplace/publisher/submit')} class="text-primary hover:underline"
					>Submit your first package</a
				>

				to see its review status here.
			{:else}
				Submissions appear here once your publisher application is approved.
			{/if}
		</p>
	</div>
{:else}
	<div class="grid gap-3 md:grid-cols-2">
		{#each store.submissions as submission (submission.id)}
			<article class="border-border rounded-2xl border p-4">
				<div class="flex justify-between gap-3">
					<strong>{submission.pluginSlug}</strong>
					<span class="text-muted-foreground text-xs capitalize"
						>{submission.status.replace('_', ' ')}</span
					>
				</div>
				{#if submission.validationErrors.length}
					<ul class="text-destructive mt-3 list-inside list-disc text-xs">
						{#each submission.validationErrors as issue (issue)}
							<li>{issue.replaceAll('_', ' ')}</li>
						{/each}
					</ul>
				{/if}
				{#if submission.reviewNote}
					<p class="text-muted-foreground mt-3 text-sm">{submission.reviewNote}</p>
				{/if}
			</article>
		{/each}
	</div>
{/if}
