<script lang="ts">
	/**
	 * "Send feedback", from the sidebar and the phone's More sheet. The address
	 * is written out as well as linked: a `mailto:` link does nothing in a
	 * browser with no mail app.
	 */
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Dialog from '#lib/components/ui/dialog/index.js';
	import { SOCIAL } from '#lib/brand/copy.js';
	import { LEGAL } from '#lib/brand/legal.js';
	import { telemetry } from '#lib/telemetry/posthog.js';

	let { open = $bindable() }: { open: boolean } = $props();

	const mailto = `mailto:${LEGAL.supportEmail}?subject=${encodeURIComponent('LuminaVault feedback')}`;
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Send feedback</Dialog.Title>
			<Dialog.Description>
				Tell us what broke, what is missing, or what you expected. Nothing from your vault is
				attached.
			</Dialog.Description>
		</Dialog.Header>
		<p class="text-sm">
			Write to <span class="font-medium select-all">{LEGAL.supportEmail}</span>, or ask in public on
			Discord.
		</p>
		<Dialog.Footer>
			<Button
				variant="outline"
				href={SOCIAL.discord}
				target="_blank"
				rel="noopener noreferrer"
				onclick={() => telemetry.capture('discord_link_clicked', { surface: 'feedback' })}
			>
				Open Discord
			</Button>
			<Button href={mailto}>Write an email</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
