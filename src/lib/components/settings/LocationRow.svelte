<script lang="ts">
	/*
	 * The location fix kept for scheduled jobs: where, when, and a way to
	 * drop it. Forgetting is immediate; the next live read on the phone
	 * stores a fresh one.
	 */
	import { onMount } from 'svelte';
	import { toast } from 'svelte-sonner';
	import { Button } from '#lib/components/ui/button/index.js';
	import { friendlyLoadError } from '#lib/dashboard/format.js';
	import {
		LOCATION_PRIVACY_LINE,
		capturedLabel,
		forgetLocation,
		getLastKnownLocation,
		locationPlace,
		type LastKnownLocation,
		type LocationApi
	} from '#lib/settings/location.js';

	let { api, now = () => new Date() }: { api: LocationApi; now?: () => Date } = $props();

	let location = $state<LastKnownLocation | null>(null);
	let loadError = $state<string | null>(null);
	let busy = $state(false);

	async function load() {
		try {
			location = await getLastKnownLocation(api);
			loadError = null;
		} catch (err) {
			loadError = friendlyLoadError(err, 'Could not read the kept location.');
		}
	}

	async function forget() {
		busy = true;
		try {
			await forgetLocation(api);
			location = { cached: false };
			toast.success('Location forgotten.');
		} catch (err) {
			toast.error(friendlyLoadError(err, 'Could not forget the location.'));
		} finally {
			busy = false;
		}
	}

	onMount(() => {
		void load();
	});

	const place = $derived(location ? locationPlace(location) : null);
	const captured = $derived(location?.cached ? capturedLabel(location.capturedAt, now()) : null);
	const capturedExact = $derived(
		location?.capturedAt ? new Date(location.capturedAt).toLocaleString() : undefined
	);
</script>

<div class="flex flex-col gap-3" data-testid="location-row">
	{#if loadError}
		<p class="text-destructive text-sm">{loadError}</p>
	{:else if location}
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div class="text-sm">
				{#if place}
					<p class="font-medium">{place}</p>
					{#if captured}
						<p class="text-muted-foreground text-xs" title={capturedExact}>{captured}</p>
					{/if}
				{:else}
					<p class="text-muted-foreground">No location kept.</p>
				{/if}
			</div>
			{#if place}
				<Button variant="outline" size="sm" disabled={busy} onclick={() => void forget()}
					>Forget location</Button
				>
			{/if}
		</div>
	{:else}
		<p class="text-muted-foreground text-sm">Loading…</p>
	{/if}
	<p class="text-muted-foreground text-xs">{LOCATION_PRIVACY_LINE}</p>
</div>
