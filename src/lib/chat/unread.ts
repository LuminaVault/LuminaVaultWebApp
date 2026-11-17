/**
 * Unread proactive messages — what the Chat badge counts.
 *
 * Hermie posts into one thread per user (the server creates it titled
 * "Hermie") without being asked: the morning briefing, a standing task that
 * fired. Nothing tells a web user that happened unless they open the thread,
 * so the shell shows a count of proactive messages newer than the last time
 * this browser looked at it.
 *
 * The server keeps no read state and this client adds no endpoint for it, so
 * "last seen" is a per-conversation watermark kept in `localStorage`. It is a
 * server timestamp (the inbox's `lastMessageAt`, or a message's `createdAt`),
 * never `Date.now()`, so a skewed laptop clock cannot hide or resurrect a
 * message.
 *
 * Replying counts as reading: a proactive message older than the user's own
 * latest turn in the thread is not new, whichever device the reply came from.
 * That is also what keeps a fresh browser, with no watermark at all, from
 * announcing a month of briefings the user already answered on the phone.
 */

/** Title the server gives the proactive thread. The user may rename it; a
 *  thread seen carrying proactive messages is remembered by id as well. */
export const HERMIE_THREAD_TITLE = 'Hermie';

export interface UnreadMessageInput {
	role: string;
	origin?: string | null;
	createdAt?: string | null;
}

export interface InboxItemInput {
	id: string;
	title?: string | null;
	lastMessageAt: string;
}

function time(iso: string | null | undefined): number | null {
	if (!iso) return null;
	const ms = Date.parse(iso);
	return Number.isNaN(ms) ? null : ms;
}

/** The later of two ISO timestamps; either may be missing or garbage. */
export function laterOf(a: string | null | undefined, b: string | null | undefined): string | null {
	const ta = time(a);
	const tb = time(b);
	// A timestamp that parsed is a string, so `?? null` below never fires; it
	// is there for the type, which cannot see that through `time()`.
	if (ta === null) return tb === null ? null : (b ?? null);
	if (tb === null) return a ?? null;
	return tb > ta ? (b ?? null) : (a ?? null);
}

/** Whether proactive messages can land in this conversation. */
export function isProactiveThread(
	item: Pick<InboxItemInput, 'id' | 'title'>,
	knownIds: ReadonlySet<string>
): boolean {
	return knownIds.has(item.id) || item.title?.trim() === HERMIE_THREAD_TITLE;
}

/**
 * Whether the inbox row says something happened since `seenAt` — the cheap
 * test that decides if the thread is worth fetching. No watermark means this
 * browser never looked, so yes.
 */
export function changedSince(lastMessageAt: string, seenAt: string | null): boolean {
	const seen = time(seenAt);
	if (seen === null) return true;
	const last = time(lastMessageAt);
	return last === null ? false : last > seen;
}

/**
 * Proactive assistant messages newer than both the watermark and the user's
 * own latest turn. Messages without a usable `createdAt` are not counted:
 * there is no way to place them against either line.
 */
export function unreadProactiveCount(
	messages: readonly UnreadMessageInput[],
	seenAt: string | null
): number {
	let floor = time(seenAt) ?? Number.NEGATIVE_INFINITY;
	for (const message of messages) {
		if (message.role !== 'user') continue;
		const at = time(message.createdAt);
		if (at !== null && at > floor) floor = at;
	}
	let count = 0;
	for (const message of messages) {
		if (message.role !== 'assistant' || message.origin !== 'proactive') continue;
		const at = time(message.createdAt);
		if (at !== null && at > floor) count += 1;
	}
	return count;
}

/** The newest `createdAt` in a thread, for the watermark on open. */
export function latestMessageAt(messages: readonly UnreadMessageInput[]): string | null {
	let latest: string | null = null;
	for (const message of messages) latest = laterOf(latest, message.createdAt);
	return latest;
}

/** What the badge draws: the count, capped so it stays a dot-sized pill. */
export function unreadBadgeText(count: number): string {
	return count > 9 ? '9+' : String(count);
}

/** What a screen reader hears for the badge. */
export function unreadLabel(count: number, name = 'Hermie'): string {
	return `${count} new ${count === 1 ? 'message' : 'messages'} from ${name}`;
}
