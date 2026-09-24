<script lang="ts">
	// The sticky action rail: what you are granting, what it needs configured,
	// and the install / upgrade / uninstall decision.
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import PluginPermissionList from './PluginPermissionList.svelte';
	import type {
		MarketplacePlugin,
		PluginInstall,
		PluginPermission
	} from '#lib/marketplace/types.js';
	import Check from '@lucide/svelte/icons/check';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import LockKeyhole from '@lucide/svelte/icons/lock-keyhole';

	let {
		plugin,
		currentInstall,
		isUpgrade,
		addedPermissions,
		selectedPermissions,
		config = $bindable(),
		installing,
		hasAllPermissions,
		message,
		onTogglePermission,
		onInstall,
		onUninstall
	}: {
		plugin: MarketplacePlugin;
		currentInstall: PluginInstall | undefined;
		isUpgrade: boolean;
		addedPermissions: PluginPermission[];
		selectedPermissions: PluginPermission[];
		config: Record<string, string>;
		installing: boolean;
		hasAllPermissions: boolean;
		message: string | null;
		onTogglePermission: (permission: PluginPermission, checked: boolean) => void;
		onInstall: () => void;
		onUninstall: () => void;
	} = $props();
</script>

<aside class="border-border bg-card/55 h-fit rounded-2xl border p-5 lg:sticky lg:top-6">
	<p class="text-sm font-semibold">Install {plugin.latestVersion.version}</p>
	<p class="text-muted-foreground mt-1 text-xs capitalize">
		{plugin.latestVersion.runtimeKind} runtime
	</p>

	<div class="mt-5">
		<PluginPermissionList
			permissions={plugin.latestVersion.permissions}
			granted={selectedPermissions}
			{addedPermissions}
			{isUpgrade}
			onToggle={onTogglePermission}
		/>
	</div>

	{#if plugin.latestVersion.networkHosts.length}
		<p class="text-muted-foreground mt-3 text-xs">
			Allowed hosts: {plugin.latestVersion.networkHosts.join(', ')}
		</p>
	{/if}

	{#if plugin.configFields.length}
		<div class="mt-5 grid gap-3">
			{#each plugin.configFields as field (field.key)}
				<label class="text-sm" for={`config-${field.key}`}>
					{field.label}
					<Input
						id={`config-${field.key}`}
						class="mt-1"
						type={field.kind === 'secret' ? 'password' : field.kind === 'url' ? 'url' : 'text'}
						required={field.isRequired}
						placeholder={field.placeholder ?? ''}
						bind:value={config[field.key]}
					/>
				</label>
			{/each}
		</div>
	{/if}

	<Button class="mt-5 w-full gap-2" disabled={!hasAllPermissions || installing} onclick={onInstall}>
		{#if currentInstall}
			<Check class="size-4" aria-hidden="true" />{isUpgrade ? 'Upgrade' : 'Save settings'}
		{:else}
			<LockKeyhole class="size-4" aria-hidden="true" />Install
		{/if}
	</Button>

	{#if currentInstall}
		<Button class="mt-2 w-full" variant="destructive" disabled={installing} onclick={onUninstall}>
			Uninstall
		</Button>
	{/if}

	{#if message}
		<p class="text-muted-foreground mt-3 text-xs" role="status">{message}</p>
	{/if}

	{#if plugin.publisher.websiteURL}
		<a
			class="text-primary mt-4 flex items-center gap-1 text-xs hover:underline"
			href={plugin.publisher.websiteURL}
			target="_blank"
			rel="noreferrer external"
			>Publisher website <ExternalLink class="size-3.5" aria-hidden="true" /></a
		>
	{/if}
</aside>
