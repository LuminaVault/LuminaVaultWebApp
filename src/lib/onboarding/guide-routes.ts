/**
 * Where each spotlight target lives, on the web.
 *
 * This is the one piece of the guided start that is genuinely platform-shaped,
 * which is why it is here and not in `guided-start-steps.ts`: iOS switches
 * tabs, Android uses a NavController, and the web has URLs. The step ids and
 * the target names are the cross-platform contract; the route each target
 * happens to sit on is ours.
 *
 * ## Why the layer needs this at all
 *
 * The spotlight is mounted on the `(app)` layout so that it survives step 3's
 * navigation to `/chat`. That is the whole reason it is up there — but it also
 * means the layer outlives *any* navigation, including the user simply
 * wandering off to Settings with step 1 open. `GuidedStepLayer` gives up
 * looking for its target after five seconds and then renders a bubble with no
 * hole, so without this it would follow them around an unrelated page until
 * the five-minute timeout or until they found Skip.
 *
 * So: present where the step is being taught, absent everywhere else. The step
 * itself stays open and keeps polling — leaving the page is not a skip, and
 * coming back puts the spotlight straight back where it was.
 */

import type { Path } from '$app/types';
import { navIsActive } from '#lib/navigation/sections.js';
import type { GuideTarget } from './guided-start-steps';

/**
 * Target → route. Two steps share `/home` today, which is exactly why targets
 * are a separate vocabulary from step ids.
 */
const ROUTE_OF: Record<GuideTarget, Path> = {
	composer: 'home',
	sync: 'home',
	chat: 'chat'
};

/** The route that teaches `target`. */
export function guideTargetRoute(target: GuideTarget): Path {
	return ROUTE_OF[target];
}

/**
 * Whether `pathname` is the page that teaches `target`.
 *
 * Matching is `navIsActive`'s, deliberately: the sidebar decides `/chat/abc` is
 * still Chat, and a spotlight that disagreed with the nav about what page you
 * are on would be its own kind of wrong.
 */
export function isGuideTargetOnRoute(target: GuideTarget, pathname: string): boolean {
	return navIsActive(ROUTE_OF[target], trimTrailingSlash(pathname));
}

function trimTrailingSlash(pathname: string): string {
	return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
}
