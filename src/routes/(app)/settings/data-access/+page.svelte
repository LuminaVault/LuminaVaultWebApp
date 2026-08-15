<script lang="ts">
	import { onMount } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import PageHeader from '$lib/components/parity/PageHeader.svelte';
	import StatePanel from '$lib/components/parity/StatePanel.svelte';
	import { parityEndpoints } from '$lib/parity/endpoints';
	import { formatDateTime } from '$lib/parity/format';
	import type { AppleConsentResponse } from '$lib/parity/types';
	import type { components } from '$lib/types/generated/api';
	import { session } from '$lib/stores/session.svelte';
	import { toast } from 'svelte-sonner';
	import { ArrowLeft } from '@lucide/svelte';

	type Consent = AppleConsentResponse['consents'][number];
	type Domain = components['schemas']['AppleDataDomain'];

	let consents = $state<Consent[]>([]);
	let loading = $state(true);
	let saving = $state<Domain | null>(null);
	let error = $state<string | null>(null);

	async function load() {
		loading = true;
		error = null;
		try {
			const response = await session.api.request<AppleConsentResponse>(
				parityEndpoints.settings.appleConsent()
			);
			consents = response.consents ?? [];
		} catch (err) {
			error = err instanceof Error ? err.message : 'Could not load data access.';
		} finally {
			loading = false;
		}
	}

	async function update(
		consent: Consent,
		patch: Partial<Pick<Consent, 'allowed' | 'allowWrites'>>
	) {
		saving = consent.domain;
		try {
			await session.api.request(parityEndpoints.settings.appleConsent(), {
				method: 'PUT',
				body: {
					domain: consent.domain,
					allowed: patch.allowed ?? consent.allowed,
					allowWrites: patch.allowWrites ?? consent.allowWrites
				}
			});
			await load();
			toast.success('Data access updated.');
		} finally {
			saving = null;
		}
	}

	onMount(() => {
		void load();
	});
</script>

<div class="mx-auto flex max-w-4xl flex-col gap-6">
	<PageHeader
		title="Data Access"
		description="Manage server-side consent mirrors for native sources such as Health, Calendar, Reminders, Photos, Location, and Files."
		endpoints={['GET /v1/apple/consent', 'PUT /v1/apple/consent']}
	>
		<Button variant="ghost" size="sm" class="gap-1 px-0" href="/settings">
			<ArrowLeft class="size-4" />
			Settings
		</Button>
	</PageHeader>

	<StatePanel {loading} {error} empty={consents.length === 0} onRetry={() => void load()}>
		<div class="grid gap-3">
			{#each consents as consent (consent.domain)}
				<div class="rounded-lg border border-border/70 bg-card/40 p-4">
					<div class="flex flex-wrap items-center justify-between gap-3">
						<div>
							<p class="font-medium capitalize">{consent.domain}</p>
							<p class="text-muted-foreground text-xs">
								Last sync: {formatDateTime(consent.lastSyncAt)}
							</p>
						</div>
						<div class="flex flex-wrap gap-4 text-sm">
							<label class="flex items-center gap-2">
								<input
									type="checkbox"
									checked={consent.allowed}
									disabled={saving === consent.domain}
									onchange={(event) =>
										void update(consent, { allowed: event.currentTarget.checked })}
								/>
								Allow read
							</label>
							<label class="flex items-center gap-2">
								<input
									type="checkbox"
									checked={consent.allowWrites}
									disabled={saving === consent.domain || !consent.allowed}
									onchange={(event) =>
										void update(consent, { allowWrites: event.currentTarget.checked })}
								/>
								Allow writes
							</label>
						</div>
					</div>
				</div>
			{/each}
		</div>
	</StatePanel>
</div>
