// The channel a page uses to tell the shell what it is called.
//
// The shell header names the current route for every page. Most routes it can
// work out from `navGroups`, but it cannot know the name of a space, a
// workflow run, or a plugin — so those pages announce it here instead of
// rendering a second title underneath the first.
//
// A module singleton holding `$state`, matching how `session`, `teamsStore`
// and `marketplaceStore` already work in this codebase.

class PageChrome {
	/** Overrides the route-derived title while a page is mounted. */
	title = $state<string | null>(null);
}

export const pageChrome = new PageChrome();

/**
 * Sets the shell title for as long as the calling component is mounted, and
 * clears it on the way out so the next route falls back to its own name.
 *
 * Call at component init:
 *   setPageTitle(() => space?.name);
 */
export function setPageTitle(get: () => string | null | undefined): void {
	$effect(() => {
		pageChrome.title = get() ?? null;
		return () => {
			pageChrome.title = null;
		};
	});
}
