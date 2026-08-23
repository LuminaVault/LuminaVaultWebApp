<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import AppCommandHeader from '$lib/components/shell/AppCommandHeader.svelte';
	import MobileDock from '$lib/components/shell/MobileDock.svelte';
	import { Button } from '$lib/components/ui/button';
	import { ScrollArea } from '$lib/components/ui/scroll-area';
	import { ensureSessionBootstrapped } from '$lib/auth/session-init';
	import { navGroups, navIsActive } from '$lib/navigation/sections';
	import { session } from '$lib/stores/session.svelte';
	import { teamsStore } from '$lib/teams/teams.svelte';
	import { flyUp } from '$lib/motion';

	let { children } = $props();

	let ready = $state(false);

	const routeChrome = $derived.by(() => {
		const path = page.url.pathname;
		if (path === '/home' || path.startsWith('/home/')) {
			return { eyebrow: 'Command Center', title: 'Home' };
		}
		if (path === '/chat' || path.startsWith('/chat/')) {
			return { eyebrow: 'Agent Core', title: 'Think' };
		}
		if (path.startsWith('/spaces')) return { eyebrow: 'Vault', title: 'Spaces' };
		if (path.startsWith('/brain')) return { eyebrow: 'Knowledge', title: 'Brain' };
		if (path.startsWith('/settings')) return { eyebrow: 'System', title: 'Settings' };
		const segment = path.split('/').filter(Boolean)[0] ?? 'app';
		return {
			eyebrow: 'LuminaVault',
			title: segment.charAt(0).toUpperCase() + segment.slice(1)
		};
	});

	const isChatRoute = $derived(navIsActive('/chat', page.url.pathname));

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
						onchange={async (event) => {
							teamsStore.selectVault(event.currentTarget.value);
							await invalidateAll();
						}}
					>
						{#each teamsStore.vaults as vault (vault.id)}
							<option value={vault.id}
								>{vault.isPersonal ? 'Personal · ' : 'Team · '}{vault.name}</option
							>
						{/each}
					</select>
				{/if}
				<nav class="flex flex-col gap-5" aria-label="Sections">
					{#each navGroups as section (section.group)}
						<div class="flex flex-col gap-0.5">
							<p class="lv-kicker mb-1.5 px-3">{section.group}</p>
							{#each section.items as item (item.href)}
								{@const active = navIsActive(item.href, page.url.pathname)}
								<a
									href={item.href}
									aria-current={active ? 'page' : undefined}
									class="hover:bg-muted/60 flex items-center gap-3 rounded-lg px-3 py-1.5 text-sm transition-colors {active
										? 'bg-muted text-primary font-medium'
										: 'text-muted-foreground hover:text-foreground'}"
								>
									<item.icon class="size-4 shrink-0" aria-hidden="true" />
									{item.label}
								</a>
							{/each}
						</div>
					{/each}
				</nav>
			</ScrollArea>
		</aside>

		<div class="flex min-w-0 flex-1 flex-col">
			<header
				class="border-border lv-glass-card mx-3 mt-3 flex items-center justify-between border-b-0 px-4 py-3 md:mx-0 md:mt-0 md:rounded-none md:border-b md:bg-black/10 md:shadow-none"
			>
				<AppCommandHeader eyebrow={routeChrome.eyebrow} title={routeChrome.title} />
				<Button variant="ghost" size="sm" onclick={logout}>Sign out</Button>
			</header>

			<main
				class="flex min-h-0 flex-1 flex-col p-4 md:p-6 {isChatRoute
					? 'pb-0'
					: 'pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-6'}"
			>
				<!-- Page view models fetch per active vault on mount, so switching
				     vaults has to remount the route subtree. Keying on the vault id
				     buys exactly what the old window.location.reload() did, without
				     throwing away the app shell and re-running the session
				     bootstrap. `invalidateAll` above covers any load functions. -->
				{#key session.activeVaultId}
					<div class="flex min-h-0 flex-1 flex-col" transition:flyUp={{ y: 10, duration: 220 }}>
						{@render children()}
					</div>
				{/key}
			</main>
		</div>

		<MobileDock />
	</div>
{:else}
	<div class="lv-aurora-bg flex min-h-dvh items-center justify-center">
		<p class="text-muted-foreground text-sm">Loading…</p>
	</div>
{/if}
