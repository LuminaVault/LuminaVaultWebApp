/**
 * The iOS app's deep links (`luminavault://…`), as web routes.
 *
 * The server writes these into chat messages and pushes for the phone — the
 * daily brief arrives in chat as `[Your brief is ready — 4 cards](luminavault://brief)`.
 * A browser can't open that scheme, and the chat sanitiser drops it, leaving
 * a link that goes nowhere. `renderChatMarkdown` rewrites every app link
 * through `appDeepLinkToRoute`: a known one becomes its web twin, an unknown
 * one becomes plain text.
 *
 * Keep the table in step with the iOS router. A new deep link the server
 * starts sending shows up here as text until it is added.
 */

/** The daily brief: the first tab on `/today`. */
export const BRIEF_PATH = '/today/brief';

/** `/today?meeting=<eventId>` opens that meeting's pre-meeting brief. */
export const MEETING_PARAM = 'meeting';

/** The web twin of `luminavault://meeting/<eventId>`, the pre-meeting push. */
export function meetingBriefPath(eventId: string): string {
	return `/today?${MEETING_PARAM}=${encodeURIComponent(eventId)}`;
}

const APP_SCHEME = /^luminavault:/i;

/** True for any `luminavault:` href, known or not. */
export function isAppDeepLink(href: string): boolean {
	return APP_SCHEME.test(href.trim());
}

function decodeSegment(segment: string): string | null {
	try {
		return decodeURIComponent(segment);
	} catch {
		return null;
	}
}

/**
 * The web route for an app deep link, or `null` when it has none (including
 * anything that is not a `luminavault:` link at all).
 *
 * - `luminavault://brief` → `/today/brief`
 * - `luminavault://learned` → `/today?learned=1` (the `LEARNED_PARAM` deep link)
 * - `luminavault://memory/<id>` → `/memories?memory=<id>`
 * - `luminavault://meeting/<eventId>` → `/today?meeting=<eventId>`
 */
export function appDeepLinkToRoute(href: string): string | null {
	const trimmed = href.trim();
	if (!APP_SCHEME.test(trimmed)) return null;

	// `luminavault://memory/abc?x=1` → `memory/abc`. The query and fragment
	// carry nothing any of these routes reads.
	const rest = trimmed.replace(APP_SCHEME, '').replace(/^\/\//, '');
	const path = rest.split(/[?#]/, 1)[0] ?? '';
	const segments = path.split('/').filter((segment) => segment.length > 0);
	const [host, ...tail] = segments;
	if (!host) return null;

	switch (host.toLowerCase()) {
		case 'brief':
			return tail.length === 0 ? BRIEF_PATH : null;
		case 'learned':
			return tail.length === 0 ? '/today?learned=1' : null;
		case 'memory': {
			if (tail.length !== 1) return null;
			const id = decodeSegment(tail[0]);
			return id ? `/memories?memory=${encodeURIComponent(id)}` : null;
		}
		case 'meeting': {
			if (tail.length !== 1) return null;
			const id = decodeSegment(tail[0]);
			return id ? meetingBriefPath(id) : null;
		}
		default:
			return null;
	}
}
