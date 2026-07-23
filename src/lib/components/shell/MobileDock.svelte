<script lang="ts">
	import { page } from '$app/state';

	const dockItems = [
		{ href: '/home', label: 'Home', icon: '/icons/tab/home.webp' },
		{ href: '/chat', label: 'Chat', icon: '/icons/tab/think.webp' },
		{ href: '/spaces', label: 'Spaces', icon: '/icons/tab/spaces.webp' },
		{ href: '/brain', label: 'Brain', icon: '/icons/tab/brain.svg' },
		{ href: '/settings', label: 'Settings', icon: '/icons/tab/settings.webp' }
	] as const;

	function isActive(href: string): boolean {
		const path = page.url.pathname;
		if (href === '/chat') return path === '/chat' || path.startsWith('/chat/');
		return path === href || path.startsWith(`${href}/`);
	}
</script>

<nav
	class="lv-mobile-dock border-border fixed inset-x-0 bottom-0 z-40 md:hidden"
	aria-label="Primary navigation"
>
	<ul class="mx-auto flex max-w-lg items-stretch justify-around gap-1 px-2 py-2">
		{#each dockItems as item (item.href)}
			<li class="flex-1">
				<a
					href={item.href}
					class="lv-dock-item flex flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-[10px] font-medium tracking-wide transition-transform {isActive(
						item.href
					)
						? 'lv-dock-item-active text-primary'
						: 'text-muted-foreground'}"
					aria-current={isActive(item.href) ? 'page' : undefined}
				>
					<img src={item.icon} alt="" class="size-6 opacity-90" />
					<span>{item.label}</span>
				</a>
			</li>
		{/each}
	</ul>
</nav>
