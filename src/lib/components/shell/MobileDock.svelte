<script lang="ts">
	// Phone navigation. Five primary destinations keep their brand artwork —
	// they are the same five iOS puts in its tab bar — and "More" opens the
	// full grouped index from `#lib/navigation/sections.js`, so nothing in the app
	// is unreachable on a phone.
	import { resolveRoute } from '#lib/navigation/resolve-route.js';
	import { page } from '$app/state';
	import { navIsActive, visibleNavGroups } from '#lib/navigation/sections.js';
	import { communityStatus } from '#lib/community/community.svelte.js';
	import { Sheet, SheetContent, SheetHeader, SheetTitle } from '#lib/components/ui/sheet/index.js';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import MessageCircleHeart from '@lucide/svelte/icons/message-circle-heart';
	import UnreadBadge from '#lib/components/shell/UnreadBadge.svelte';
	import { chatUnread } from '#lib/shell/status.svelte.js';
	import { unreadLabel } from '#lib/chat/unread.js';

	let { onFeedback }: { onFeedback: () => void } = $props();

	const dockItems = [
		// `iconSize` is the file's intrinsic pixel size (static/icons/tab), so the
		// browser reserves the box before the image arrives.
		{ href: 'home', label: 'Home', icon: '/icons/tab/home.webp', iconSize: 512 },
		{ href: 'chat', label: 'Chat', icon: '/icons/tab/think.webp', iconSize: 512 },
		{ href: 'spaces', label: 'Spaces', icon: '/icons/tab/spaces.webp', iconSize: 512 },
		{ href: 'brain', label: 'Brain', icon: '/icons/tab/brain.svg', iconSize: 24 },
		{ href: 'settings', label: 'Settings', icon: '/icons/tab/settings.webp', iconSize: 512 }
	] as const;

	let sheetOpen = $state(false);

	const itemClass =
		'lv-dock-item flex flex-col items-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-medium tracking-wide transition-transform';
</script>

<nav
	class="lv-mobile-dock border-border fixed inset-x-0 bottom-0 z-40 md:hidden"
	aria-label="Primary navigation"
>
	<ul class="mx-auto flex max-w-lg items-stretch justify-around gap-0.5 px-2 py-2">
		{#each dockItems as item (item.href)}
			{@const active = navIsActive(item.href, page.url.pathname)}
			<li class="flex-1">
				<a
					href={resolveRoute(item.href)}
					class="{itemClass} {active
						? 'lv-dock-item-active text-primary'
						: 'text-muted-foreground'}"
					aria-current={active ? 'page' : undefined}
				>
					<span class="relative">
						<img
							src={item.icon}
							alt=""
							class="size-6 object-contain opacity-90"
							width={item.iconSize}
							height={item.iconSize}
							loading="lazy"
							decoding="async"
						/>
						{#if item.href === 'chat'}
							<UnreadBadge
								count={chatUnread.total}
								decorative
								class="absolute -top-1.5 -right-2.5"
							/>
						{/if}
					</span>
					<span>{item.label}</span>
					{#if item.href === 'chat' && chatUnread.total > 0}
						<span class="sr-only">{unreadLabel(chatUnread.total)}</span>
					{/if}
				</a>
			</li>
		{/each}
		<li class="flex-1">
			<button
				type="button"
				class="{itemClass} text-muted-foreground w-full"
				aria-haspopup="dialog"
				aria-expanded={sheetOpen}
				onclick={() => (sheetOpen = true)}
			>
				<Ellipsis class="size-6" aria-hidden="true" />
				<span>More</span>
			</button>
		</li>
	</ul>
</nav>

<Sheet bind:open={sheetOpen}>
	<SheetContent side="bottom" class="max-h-[85dvh] overflow-y-auto">
		<SheetHeader>
			<SheetTitle>Go to</SheetTitle>
		</SheetHeader>
		<nav class="flex flex-col gap-5 px-4 pb-4" aria-label="All sections">
			{#each visibleNavGroups((feature) => feature === 'community' && communityStatus.enabled) as section (section.group)}
				<div class="flex flex-col gap-0.5">
					<p class="lv-kicker mb-1.5">{section.group}</p>
					{#each section.items as item (item.href)}
						{@const active = navIsActive(item.href, page.url.pathname)}
						<a
							href={resolveRoute(item.href)}
							aria-current={active ? 'page' : undefined}
							onclick={() => (sheetOpen = false)}
							class="hover:bg-muted/60 flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm transition-colors {active
								? 'bg-muted text-primary font-medium'
								: 'text-muted-foreground'}"
						>
							<item.icon class="size-4 shrink-0" aria-hidden="true" />
							{item.label}
							{#if item.href === 'chat'}
								<UnreadBadge count={chatUnread.total} class="ml-auto" />
							{/if}
						</a>
					{/each}
				</div>
			{/each}
		</nav>
		<div class="border-border border-t px-4 pt-3 pb-8">
			<button
				type="button"
				class="hover:bg-muted/60 text-muted-foreground flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm transition-colors"
				aria-haspopup="dialog"
				onclick={() => {
					sheetOpen = false;
					onFeedback();
				}}
			>
				<MessageCircleHeart class="size-4 shrink-0" aria-hidden="true" />
				Send feedback
			</button>
		</div>
	</SheetContent>
</Sheet>
