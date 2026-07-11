<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { ScrollArea } from '$lib/components/ui/scroll-area';
	import { ensureSessionBootstrapped } from '$lib/auth/session-init';
	import { session } from '$lib/stores/session.svelte';
	import { teamsStore } from '$lib/teams/teams.svelte';

	let { children } = $props();

	let ready = $state(false);

	const navItems = [
		{ href: '/home', label: 'Home', icon: '/icons/tab/home.webp' },
		{ href: '/analytics', label: 'Analytics', icon: '/icons/tab/brain.svg' },
		{ href: '/spaces', label: 'Spaces', icon: '/icons/tab/spaces.webp' },
		{ href: '/teams', label: 'Teams', icon: '/icons/tab/spaces.webp' },
		{ href: '/boards', label: 'Boards', icon: '/icons/tab/think.webp' },
		{ href: '/brain', label: 'Brain', icon: '/icons/tab/brain.svg' },
		{ href: '/chat', label: 'Chats', icon: '/icons/tab/think.webp' },
		{ href: '/workflows', label: 'Workflows', icon: '/icons/tab/settings.webp' },
		{ href: '/marketplace', label: 'Marketplace', icon: '/icons/tab/settings.webp' },
		{ href: '/router', label: 'Router', icon: '/icons/tab/brain.svg' },
		{ href: '/settings', label: 'Settings', icon: '/icons/tab/settings.webp' }
	] as const;

	onMount(() => {
		const onFocus = () => {
			void session.refreshCurrentUserIfNeeded();
			void teamsStore.load();
		};

		void (async () => {
			await ensureSessionBootstrapped();

			if (!session.isAuthenticated) {
				await goto(`/login?redirect=${encodeURIComponent(page.url.pathname)}`);
				return;
			}

			if (!session.vaultInitialized) {
				await goto('/vault/create');
				return;
			}

			void session.refreshCurrentUserIfNeeded();
			window.addEventListener('focus', onFocus);
			ready = true;
		})();

		return () => window.removeEventListener('focus', onFocus);
	});

	async function logout() {
		await session.signOut();
		await goto('/login');
	}
</script>

{#if ready}
	<div class="lv-aurora-bg flex min-h-dvh">
		<aside
			class="border-border hidden w-64 shrink-0 flex-col border-r bg-black/20 backdrop-blur-md md:flex"
		>
			<div class="border-border flex items-center gap-3 border-b px-4 py-5">
				<img src="/brand/winged-scroll-vault.webp" alt="" class="size-10" />
				<div>
					<p class="text-sm font-semibold tracking-wide text-primary lv-display">LuminaVault</p>
					<p class="text-muted-foreground truncate text-xs">{session.email ?? 'Signed in'}</p>
				</div>
			</div>

			<ScrollArea class="flex-1 px-2 py-3">
				{#if teamsStore.vaults.length > 0}
					<label class="mb-3 block px-2 text-xs text-muted-foreground" for="active-vault">
						Active vault
					</label>
					<select
						id="active-vault"
						class="border-border bg-background mb-4 w-full rounded-lg border px-3 py-2 text-sm"
						value={teamsStore.activeVault?.id}
						onchange={(event) => {
							teamsStore.selectVault(event.currentTarget.value);
							window.location.reload();
						}}
					>
						{#each teamsStore.vaults as vault (vault.id)}
							<option value={vault.id}
								>{vault.isPersonal ? 'Personal · ' : 'Team · '}{vault.name}</option
							>
						{/each}
					</select>
				{/if}
				<nav class="flex flex-col gap-1">
					{#each navItems as item (item.href)}
						<a
							href={item.href}
							class="hover:bg-muted/60 flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors {page
								.url.pathname === item.href
								? 'bg-muted text-primary'
								: 'text-muted-foreground'}"
						>
							<img src={item.icon} alt="" class="size-5 opacity-90" />
							{item.label}
						</a>
					{/each}
				</nav>
			</ScrollArea>
		</aside>

		<div class="flex min-w-0 flex-1 flex-col">
			<header
				class="border-border flex items-center justify-between border-b bg-black/10 px-4 py-3 backdrop-blur-sm md:px-6"
			>
				<div class="flex items-center gap-2 md:hidden">
					<img src="/brand/winged-scroll-vault.webp" alt="" class="size-8" />
					<span class="font-medium text-primary">LuminaVault</span>
				</div>
				<Badge variant="outline" class="border-primary/40 text-primary hidden md:inline-flex">
					Home
				</Badge>
				<Button variant="ghost" size="sm" onclick={logout}>Sign out</Button>
			</header>

			<main class="flex-1 p-4 md:p-6">
				{@render children()}
			</main>
		</div>
	</div>
{:else}
	<div class="lv-aurora-bg flex min-h-dvh items-center justify-center">
		<p class="text-muted-foreground text-sm">Loading…</p>
	</div>
{/if}
