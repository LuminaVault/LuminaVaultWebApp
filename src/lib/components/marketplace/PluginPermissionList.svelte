<script lang="ts">
	// The consent step: what this extension is asking to reach, and — on an
	// upgrade — what it is asking for that it did not have before.
	//
	// Its own component because it is the one part of an install that is a
	// security decision, and because the escalation warning here rendered
	// completely unstyled until `--color-warning` was defined.
	import type { PluginPermission } from '#lib/marketplace/types.js';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';

	let {
		permissions,
		granted,
		addedPermissions,
		isUpgrade,
		onToggle
	}: {
		permissions: PluginPermission[];
		granted: PluginPermission[];
		/** Permissions this version wants that the installed one did not have. */
		addedPermissions: PluginPermission[];
		isUpgrade: boolean;
		onToggle: (permission: PluginPermission, checked: boolean) => void;
	} = $props();

	// Plain-language names. The raw scopes are how the server thinks about
	// this; they are not what someone approving an install should have to read.
	const permissionLabels: Record<PluginPermission, string> = {
		'memory.read': 'Read memories',
		'memory.write': 'Create memories',
		'vault.read': 'Read vault files',
		'vault.write': 'Create or update vault files',
		'network.fetch': 'Contact the listed websites',
		'output.emit': 'Return structured output'
	};

	const escalating = $derived(isUpgrade && addedPermissions.length > 0);
</script>

<p class="text-sm font-medium">Requested permissions</p>

{#if escalating}
	<p
		class="border-warning/40 bg-warning/10 mt-2 flex gap-2 rounded-lg border p-2.5 text-xs"
		role="alert"
	>
		<TriangleAlert class="text-warning mt-px size-4 shrink-0" aria-hidden="true" />
		<span>
			This upgrade adds {addedPermissions.length} permission{addedPermissions.length === 1
				? ''
				: 's'}. Review and approve each new capability before continuing.
		</span>
	</p>
{/if}

{#if permissions.length === 0}
	<p class="text-muted-foreground mt-2 text-xs">No data permissions requested.</p>
{:else}
	<div class="mt-3 grid gap-2">
		{#each permissions as permission (permission)}
			{@const isNew = escalating && addedPermissions.includes(permission)}
			<label
				class="flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2 text-sm {isNew
					? 'border-warning/50 bg-warning/5'
					: 'border-border'}"
			>
				<input
					type="checkbox"
					checked={granted.includes(permission)}
					onchange={(event) => onToggle(permission, event.currentTarget.checked)}
				/>
				<span class="flex-1">{permissionLabels[permission]}</span>
				{#if isNew}<span class="text-primary shrink-0 text-xs font-medium">New</span>{/if}
			</label>
		{/each}
	</div>
{/if}
