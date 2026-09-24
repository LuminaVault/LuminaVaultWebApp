<script lang="ts">
	import { PUBLIC_API_BASE_URL } from '$app/env/public';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import {
		getApiBaseUrlOverride,
		getEffectiveApiBaseUrl,
		isValidApiBaseUrl,
		probeHealth,
		setApiBaseUrlOverride
	} from '#lib/settings/api-base-url.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { toast } from 'svelte-sonner';

	let urlInput = $state(getApiBaseUrlOverride() ?? PUBLIC_API_BASE_URL);
	let testing = $state(false);
	let error = $state<string | null>(null);

	const effectiveUrl = $derived(getEffectiveApiBaseUrl());

	async function testAndSave() {
		const trimmed = urlInput.trim();
		if (!trimmed) {
			error = 'Enter a valid http:// or https:// URL.';
			return;
		}
		if (!isValidApiBaseUrl(trimmed)) {
			error = 'Use an absolute https:// URL (http:// is allowed only for localhost/private hosts).';
			return;
		}

		testing = true;
		error = null;
		try {
			const ok = await probeHealth(trimmed);
			if (!ok) {
				error = `Couldn't reach ${trimmed}/health. Check the URL and that your server is running.`;
				return;
			}

			setApiBaseUrlOverride(trimmed);
			session.resetApiClient();
			await session.signOut();
			toast.success('Server URL saved. Sign in again against the new host.');
			await goto(resolve('login'));
		} finally {
			testing = false;
		}
	}

	function clearOverride() {
		setApiBaseUrlOverride(null);
		urlInput = PUBLIC_API_BASE_URL;
		session.resetApiClient();
		toast.message('Server override cleared. Using build-time default.');
	}
</script>

<div class="flex flex-col gap-6 pb-8">
	<header class="flex flex-col gap-3">
		<div>
			<p class="text-muted-foreground mt-1 text-sm">
				Point this browser at a different LuminaVault server. The setting stays on this device, and
				saving signs you out.
			</p>
		</div>
	</header>

	<SettingsSection title="Server address">
		<p class="text-muted-foreground text-sm">
			Currently connected to <span class="font-mono text-foreground">{effectiveUrl}</span>
		</p>
		<div class="mt-3 flex flex-col gap-3">
			<Input bind:value={urlInput} placeholder="http://127.0.0.1:8080" autocomplete="url" />
			<div class="flex flex-wrap gap-2">
				<Button disabled={testing} onclick={() => void testAndSave()}>
					{testing ? 'Testing…' : 'Test & save'}
				</Button>
				<Button variant="outline" onclick={clearOverride}>Clear override</Button>
			</div>
		</div>
		<p class="text-muted-foreground mt-3 text-xs">
			Build-time default: <span class="font-mono">{PUBLIC_API_BASE_URL}</span>
		</p>
	</SettingsSection>

	{#if error}
		<p class="text-destructive text-sm" role="alert">{error}</p>
	{/if}
</div>
