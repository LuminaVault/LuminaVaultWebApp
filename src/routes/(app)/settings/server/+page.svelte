<script lang="ts">
	import { PUBLIC_API_BASE_URL } from '$env/static/public';
	import { goto } from '$app/navigation';
	import SettingsSection from '$lib/components/settings/SettingsSection.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import {
		getApiBaseUrlOverride,
		getEffectiveApiBaseUrl,
		isValidApiBaseUrl,
		probeHealth,
		setApiBaseUrlOverride
	} from '$lib/settings/api-base-url';
	import { session } from '$lib/stores/session.svelte';
	import { toast } from 'svelte-sonner';
	import { ArrowLeft } from '@lucide/svelte';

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
			await goto('/login');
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
		<Button variant="ghost" size="sm" class="w-fit gap-1 px-0" href="/settings">
			<ArrowLeft class="size-4" />
			Settings
		</Button>
		<div>
			<h1 class="text-2xl font-semibold tracking-tight">Server Connection</h1>
			<p class="text-muted-foreground mt-1 text-sm">
				Override the API base URL at runtime (stored in localStorage). Saving signs you out.
			</p>
		</div>
	</header>

	<SettingsSection title="API base URL">
		<p class="text-muted-foreground text-sm">
			Active URL: <span class="font-mono text-foreground">{effectiveUrl}</span>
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
