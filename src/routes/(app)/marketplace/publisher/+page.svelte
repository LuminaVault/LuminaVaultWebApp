<script lang="ts">
	// Who you are as a publisher: the application if you have not applied, your
	// standing if you have.
	import { resolve } from '$app/paths';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import {
		publisherStore,
		type PublisherApplication
	} from '#lib/marketplace/publisher-store.svelte.js';
	import CheckCircle2 from '@lucide/svelte/icons/check-circle-2';
	import Clock3 from '@lucide/svelte/icons/clock-3';

	const store = publisherStore;

	let application = $state<PublisherApplication>({
		handle: '',
		displayName: '',
		websiteURL: '',
		bio: ''
	});

	function submit(event: SubmitEvent) {
		event.preventDefault();
		void store.apply(application);
	}
</script>

{#if store.loading}
	<div class="border-border bg-card/45 h-56 animate-pulse rounded-2xl border"></div>
{:else if !store.publisher}
	<form
		class="border-border bg-card/55 grid gap-4 rounded-2xl border p-6 sm:grid-cols-2"
		onsubmit={submit}
	>
		<div class="sm:col-span-2">
			<h3 class="font-semibold">Apply to publish</h3>
			<p class="text-muted-foreground mt-1 text-sm">
				Applications are reviewed before packages can be submitted.
			</p>
		</div>
		<label class="text-sm sm:col-span-1" for="publisher-handle">
			Publisher handle
			<Input id="publisher-handle" class="mt-1" required bind:value={application.handle} />
		</label>
		<label class="text-sm sm:col-span-1" for="publisher-name">
			Display name
			<Input id="publisher-name" class="mt-1" required bind:value={application.displayName} />
		</label>
		<label class="text-sm sm:col-span-2" for="publisher-url">
			Website
			<Input id="publisher-url" type="url" class="mt-1" bind:value={application.websiteURL} />
		</label>
		<label class="text-sm sm:col-span-2" for="publisher-bio">
			About your work
			<textarea
				id="publisher-bio"
				class="border-input bg-background mt-1 w-full rounded-lg border px-2.5 py-1 text-sm"
				rows="4"
				bind:value={application.bio}></textarea>
		</label>
		{#if store.error}
			<p class="text-destructive text-sm sm:col-span-2" role="alert">{store.error}</p>
		{/if}
		<Button class="w-fit sm:col-span-2" type="submit">Submit application</Button>
	</form>
{:else}
	<section
		class="border-border bg-card/55 flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5"
	>
		<div>
			<p class="font-semibold">{store.publisher.displayName}</p>
			<p class="text-muted-foreground text-sm">@{store.publisher.handle}</p>
		</div>
		<span class="flex items-center gap-2 text-sm">
			{#if store.publisher.verified}
				<CheckCircle2 class="text-primary size-4" aria-hidden="true" />Approved
			{:else}
				<Clock3 class="size-4" aria-hidden="true" />Review pending
			{/if}
		</span>
	</section>

	{#if store.isVerified}
		<p class="text-muted-foreground text-sm">
			You are approved to publish.

			<a href={resolve('marketplace/publisher/submit')} class="text-primary hover:underline"
				>Submit a package</a
			>

			.
		</p>
	{:else}
		<p class="text-muted-foreground text-sm">
			We will email you when your application is reviewed. You can submit packages once approved.
		</p>
	{/if}
{/if}
