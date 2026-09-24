<script lang="ts">
	// Owns the whole "download the vault as a ZIP" interaction — the in-flight
	// flag, the call, and the success/error toast — so the vault page and the
	// settings page (task 6) share one implementation instead of two copies of
	// the same eleven lines.
	import { Button } from '#lib/components/ui/button/index.js';
	import { session } from '#lib/stores/session.svelte.js';
	import { downloadVaultExport } from '#lib/vault/export.js';
	import { Download } from '@lucide/svelte';
	import { toast } from 'svelte-sonner';

	let { label }: { label: string } = $props();

	let exporting = $state(false);

	async function exportVault() {
		exporting = true;
		try {
			await downloadVaultExport(session.api);
			toast.success('Export started.');
		} catch (error) {
			toast.error(session.formatError(error));
		} finally {
			exporting = false;
		}
	}
</script>

<Button variant="outline" size="sm" class="gap-1" onclick={exportVault} disabled={exporting}>
	<Download class="size-3.5" />
	{exporting ? 'Preparing…' : label}
</Button>
