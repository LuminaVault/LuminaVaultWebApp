<script lang="ts">
	import { resolve } from '$app/paths';
	import { PUBLIC_API_BASE_URL } from '$app/env/public';
	import { BRAND } from '#lib/brand/copy.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import LandingNav from '#lib/components/landing/LandingNav.svelte';
	import LandingFooter from '#lib/components/landing/LandingFooter.svelte';
	import { mcpUrl, museMessage } from '#lib/settings/mcp-setup.js';
	import { toast } from 'svelte-sonner';

	// The static build-time origin, never the signed-in override in
	// localStorage: this page is the same for everyone.
	const url = mcpUrl(PUBLIC_API_BASE_URL);
	const message = museMessage(url);
	const settingsHref = resolve('settings/agent-connections');

	const title = 'Connect your AI assistant';
	const summary = `${BRAND.name} runs an MCP server. Any assistant that speaks MCP can search and read your vault with a key you create and can revoke anytime.`;

	async function copy(text: string, label: string) {
		try {
			await navigator.clipboard.writeText(text);
			toast.success(`${label} copied.`);
		} catch {
			toast.error('Could not copy.');
		}
	}
</script>

<svelte:head>
	<title>{title} — {BRAND.name}</title>
	<meta name="description" content={summary} />
	<meta property="og:title" content="{title} — {BRAND.name}" />
	<meta property="og:description" content={summary} />
	<meta property="og:type" content="article" />
	<meta name="robots" content="index, follow" />
</svelte:head>

<div class="lv-aurora-bg min-h-dvh text-foreground">
	<LandingNav showSections={false} />
	<main class="mx-auto max-w-2xl px-4 pt-16 pb-24 sm:px-6">
		<header>
			<h1 class="lv-display text-3xl font-semibold text-balance sm:text-4xl">{title}</h1>
			<p class="mt-4 text-lg text-muted-foreground">{summary}</p>
			<p class="mt-3 text-sm text-muted-foreground">
				A new key can only search and read until you allow changes. Keys are made in
				<a href={settingsHref} class="underline hover:text-foreground"
					>Settings, Connect your AI assistant</a
				>, and each one is shown once.
			</p>
		</header>

		<hr class="lv-vault-seam my-10" />

		<div class="flex flex-col gap-10">
			<section id="muse" class="scroll-mt-20">
				<h2 class="lv-display text-xl font-semibold">Connect Muse</h2>
				<p class="mt-3 leading-relaxed text-muted-foreground">
					Muse builds the connection itself when you ask it to. It needs a key.
				</p>
				<ol
					class="mt-4 flex list-decimal flex-col gap-4 pl-5 leading-relaxed text-muted-foreground"
				>
					<li>
						In <a href={settingsHref} class="underline hover:text-foreground"
							>Settings, Connect your AI assistant</a
						>, create a key named Muse with the client set to Other MCP client, and copy it.
					</li>
					<li>
						Send this to Muse.
						<pre
							class="mt-2 rounded-lg border border-border bg-muted/30 p-3 text-xs leading-5 whitespace-pre-wrap text-foreground">{message}</pre>
						<div class="mt-2">
							<Button variant="outline" size="sm" onclick={() => void copy(message, 'Message')}
								>Copy message</Button
							>
						</div>
					</li>
					<li>Enter the key only in the secure prompt Muse opens, never in the chat.</li>
				</ol>
			</section>

			<section id="any-client" class="scroll-mt-20">
				<h2 class="lv-display text-xl font-semibold">Any MCP client</h2>
				<p class="mt-3 leading-relaxed text-muted-foreground">
					Works with Claude Code, Codex, Hermes and any client that can reach a remote MCP server
					and send a header. Settings has a ready-made command for the first three.
				</p>
				<dl
					class="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-lg border border-border bg-muted/30 p-4 text-sm"
				>
					<dt class="text-muted-foreground">Address</dt>
					<dd class="font-mono break-all">{url}</dd>
					<dt class="text-muted-foreground">Transport</dt>
					<dd class="font-mono">Streamable HTTP</dd>
					<dt class="text-muted-foreground">Header</dt>
					<dd class="font-mono break-all">Authorization: Bearer &lt;your key&gt;</dd>
				</dl>
				<div class="mt-3">
					<Button variant="outline" size="sm" onclick={() => void copy(url, 'Address')}
						>Copy address</Button
					>
				</div>
			</section>

			<section id="safety" class="scroll-mt-20">
				<h2 class="lv-display text-xl font-semibold">Keep the key safe</h2>
				<p class="mt-3 leading-relaxed text-muted-foreground">
					Paste your key only into your assistant's secure credential prompt, never into a chat.
				</p>
				<p class="mt-3 leading-relaxed text-muted-foreground">
					If a key leaks or you stop using an assistant, revoke the key in
					<a href={settingsHref} class="underline hover:text-foreground"
						>Settings, Connect your AI assistant</a
					> and make another.
				</p>
			</section>
		</div>
	</main>
	<LandingFooter />
</div>
