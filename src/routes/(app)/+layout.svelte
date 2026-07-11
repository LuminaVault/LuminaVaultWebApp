<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { ScrollArea } from '$lib/components/ui/scroll-area';
	import { ensureSessionBootstrapped } from '$lib/auth/session-init';
	import { session } from '$lib/stores/session.svelte';
	import {
		Activity,
		Archive,
		BookOpen,
		Brain,
		CalendarDays,
		Database,
		Download,
		Home,
		Lightbulb,
		ListChecks,
		MessageCircle,
		Settings,
		Sparkles,
		Trophy
	} from '@lucide/svelte';
	import type { Component } from 'svelte';

	let { children } = $props();

	let ready = $state(false);

	type NavItem = {
		href: string;
		label: string;
		icon: Component<{ class?: string }>;
	};

	type NavSection = {
		label: string;
		items: NavItem[];
	};

	const navSections: NavSection[] = [
		{
			label: 'Core',
			items: [
				{ href: '/home', label: 'Home', icon: Home },
				{ href: '/chat', label: 'Think', icon: MessageCircle },
				{ href: '/brain', label: 'Brain', icon: Brain },
				{ href: '/spaces', label: 'Spaces', icon: BookOpen },
				{ href: '/vault', label: 'Vault', icon: Archive },
				{ href: '/memories', label: 'Memories', icon: Database }
			]
		},
		{
			label: 'Review',
			items: [
				{ href: '/today', label: 'Today', icon: CalendarDays },
				{ href: '/tasks', label: 'Tasks', icon: ListChecks },
				{ href: '/insights', label: 'Insights', icon: Lightbulb },
				{ href: '/skills', label: 'Skills', icon: Sparkles },
				{ href: '/health', label: 'Health', icon: Activity },
				{ href: '/achievements', label: 'Achievements', icon: Trophy }
			]
		},
		{
			label: 'Tools',
			items: [
				{ href: '/import', label: 'Import', icon: Download },
				{ href: '/settings', label: 'Settings', icon: Settings }
			]
		}
	];

	function isActive(href: string): boolean {
		return page.url.pathname === href || (href !== '/home' && page.url.pathname.startsWith(`${href}/`));
	}

	const activeLabel = $derived(
		navSections.flatMap((section) => section.items).find((item) => isActive(item.href))?.label ??
			'LuminaVault'
	);

	onMount(() => {
		const onFocus = () => {
			void session.refreshCurrentUserIfNeeded();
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
				<img src="/brand/winged-scroll-vault.png" alt="" class="size-10" />
				<div>
					<p class="text-sm font-semibold tracking-wide text-primary">LuminaVault</p>
					<p class="text-muted-foreground truncate text-xs">{session.email ?? 'Signed in'}</p>
				</div>
			</div>

			<ScrollArea class="flex-1 px-2 py-3">
				<nav class="flex flex-col gap-4">
					{#each navSections as section (section.label)}
						<div class="flex flex-col gap-1">
							<p class="px-3 text-[0.7rem] font-medium uppercase tracking-wide text-muted-foreground/80">
								{section.label}
							</p>
							{#each section.items as item (item.href)}
								<a
									href={item.href}
									class="hover:bg-muted/60 flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors {isActive(item.href)
										? 'bg-muted text-primary'
										: 'text-muted-foreground'}"
								>
									<item.icon class="size-4" />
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
				class="border-border flex items-center justify-between border-b bg-black/10 px-4 py-3 backdrop-blur-sm md:px-6"
			>
				<div class="flex items-center gap-2 md:hidden">
					<img src="/brand/winged-scroll-vault.png" alt="" class="size-8" />
					<span class="font-medium text-primary">LuminaVault</span>
				</div>
			<Badge variant="outline" class="border-primary/40 text-primary hidden md:inline-flex">
				{activeLabel}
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
