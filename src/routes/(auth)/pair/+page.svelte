<script lang="ts">
	/**
	 * Where a scanned sign-in code lands when it cannot reach the app.
	 *
	 * The QR encodes this URL, so an iPhone with LuminaVault installed opens the
	 * app straight at the approval screen and never loads this page — the
	 * `applinks` entry in `/.well-known/apple-app-site-association` is what makes
	 * that happen. This page exists for every other case: a desktop browser, an
	 * Android phone, or an iPhone without the app.
	 *
	 * It replaces a dead end. The previous payload was `luminavault://pair?…`,
	 * a scheme no installed app claims, so the iPhone camera answered "No usable
	 * data found" — which reads as a broken code rather than the wrong scanner.
	 */
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { APP_LINKS } from '$lib/brand/copy';

	const code = $derived(page.url.searchParams.get('code'));
	const hasPairing = $derived(Boolean(page.url.searchParams.get('id') && code));
	const iosApp = APP_LINKS.find((link) => link.platform === 'ios' && link.href);
</script>

<div class="flex flex-col gap-6">
	<div>
		<h2 class="lv-display text-lg font-semibold">Approve this sign-in</h2>
		<p class="text-muted-foreground mt-1 text-sm">
			{#if hasPairing}
				Finish in the LuminaVault app on your iPhone.
			{:else}
				This link is missing its sign-in code.
			{/if}
		</p>
	</div>

	{#if hasPairing}
		<!--
			The code is shown, not hidden: the app asks you to confirm it matches
			what the browser shows, which is what stops someone approving a
			pairing they did not start.
		-->
		<div
			class="border-primary/30 bg-card/50 flex flex-col items-center gap-2 rounded-lg border p-6"
		>
			<span class="text-muted-foreground text-xs uppercase">Confirmation code</span>
			<span class="lv-display text-primary text-3xl tracking-[0.3em]">{code}</span>
		</div>

		<ol class="text-muted-foreground flex flex-col gap-2 text-sm">
			<li>1. Open LuminaVault on your iPhone.</li>
			<li>2. Go to Settings → Approve Web Sign-In.</li>
			<li>3. Scan the code on the other screen, and check it matches the one above.</li>
		</ol>

		{#if iosApp?.href}
			<p class="text-muted-foreground text-center text-sm">
				Don't have the app yet?
				<!-- Absolute URL on another origin, so no resolve(); see eslint.config.js. -->
				<a
					href={iosApp.href}
					target="_blank"
					rel="noopener noreferrer"
					class="text-foreground hover:underline">Join the iOS beta</a
				>
			</p>
		{/if}
	{:else}
		<p class="text-muted-foreground text-sm">
			Start again from the sign-in page to get a fresh code.
		</p>
	{/if}

	<a href={resolve('/login')} class="text-muted-foreground text-center text-sm hover:underline">
		Back to sign in
	</a>
</div>
