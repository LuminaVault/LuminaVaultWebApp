import { resolve } from '$app/paths';
import type { PathnameWithSearchOrHash, ResolvedPathname } from '$app/types';

/**
 * `resolve()` for a route that is only known to be *one of* this app's routes.
 *
 * SvelteKit types `resolve()`'s parameter through a conditional on a naked type
 * parameter, so it distributes across the `Pathname` union and ends up as a
 * union of one-element tuples — `[route: '/home'] | [route: '/today'] | …`. A
 * value typed as the union itself is not assignable to that, even though every
 * member of it is individually. So `resolve('/home')` compiles and
 * `resolve(item.href)` does not, for a nav entry, a settings section, or a tab
 * whose href is `Pathname` rather than one specific literal.
 *
 * This is the single place that widens it, so the cast is stated once instead
 * of at every data-driven link. `resolve()` is still what runs, so the base
 * path is applied — and during SSR it is applied relative to the request being
 * rendered, which is why this must be called at render time and never hoisted
 * to module scope.
 */
export function resolveRoute(route: PathnameWithSearchOrHash): ResolvedPathname {
	return (resolve as (route: string) => ResolvedPathname)(route);
}
