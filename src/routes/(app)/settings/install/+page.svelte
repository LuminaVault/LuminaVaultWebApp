<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.js';
	import SettingsSection from '#lib/components/settings/SettingsSection.svelte';
	import { installApp } from '#lib/settings/install-app.svelte.js';
	import { toast } from 'svelte-sonner';

	async function install() {
		try {
			await installApp.install();
		} catch {
			toast.error('Could not open the install dialog.');
		}
	}
</script>

<div class="flex flex-col gap-6 pb-8">
	<p class="text-muted-foreground mt-1 text-sm">
		LuminaVault in its own window, with an icon in your Dock or taskbar. It is the same app and the
		same vault, and it still needs an internet connection.
	</p>

	{#if installApp.runningInstalled}
		<SettingsSection title="Installed" description="You are using the installed app." />
	{:else if installApp.justInstalled}
		<SettingsSection
			title="Installed"
			description="Open LuminaVault from your Dock, taskbar, or applications."
		/>
	{:else if installApp.way === 'button'}
		<SettingsSection title="Install" description="Your browser will ask you to confirm.">
			<div>
				<Button onclick={() => void install()}>Install LuminaVault</Button>
			</div>
		</SettingsSection>
	{:else if installApp.way === 'safari'}
		<SettingsSection title="Install from Safari" description="Needs macOS Sonoma or later.">
			<ol class="list-decimal space-y-1 pl-5 text-sm">
				<li>In the menu bar, choose <strong>File → Add to Dock</strong>.</li>
				<li>Choose <strong>Add</strong>, then open LuminaVault from the Dock.</li>
				<li>Sign in once more: the installed app keeps its own session.</li>
			</ol>
		</SettingsSection>
	{:else if installApp.way === 'browser-menu'}
		<SettingsSection
			title="Install from your browser"
			description="If neither is there, LuminaVault is already installed, or this is a private window, which cannot install apps."
		>
			<ul class="list-disc space-y-1 pl-5 text-sm">
				<li>Use the install icon at the right of the address bar.</li>
				<li>
					Or open the browser menu: <strong>Cast, save, and share → Install</strong> in Chrome,
					<strong>Apps → Install this site as an app</strong> in Edge.
				</li>
			</ul>
		</SettingsSection>
	{:else if installApp.way === 'use-computer'}
		<SettingsSection
			title="Open this page on your computer"
			description="Sign in at this address in Chrome, Edge, or Safari on your computer, then come back to this page."
		/>
	{:else}
		<SettingsSection
			title="Use Chrome, Edge, or Safari"
			description="This browser cannot install web apps. Open LuminaVault in one of those and come back to this page."
		/>
	{/if}
</div>
