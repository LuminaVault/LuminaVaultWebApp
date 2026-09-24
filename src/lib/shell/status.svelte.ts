/**
 * Live shell state: what the app is doing that outlives the page you are on.
 *
 * The one thing a chat view cannot tell you is what is happening after you
 * navigate away from it. An escalated turn runs on the server and keeps
 * streaming into a follower; walk to `/vault` and the only evidence it exists
 * is gone. This is the registry that keeps it visible.
 *
 * Deliberately a dumb registry with no opinion about runs. The chat view model
 * registers and deregisters, because it already owns the follower's lifetime
 * and already imports the session. `ChatRunFollower` stays free of globals —
 * see the note on its constructor about why that matters for its tests.
 */

import {
	changedSince,
	isProactiveThread,
	laterOf,
	unreadProactiveCount,
	type InboxItemInput,
	type UnreadMessageInput
} from '#lib/chat/unread.js';

export interface ActiveRun {
	runID: string;
	/** Where to send someone who clicks through. Null for a run started
	 *  outside a conversation. */
	conversationID: string | null;
	startedAt: number;
}

class ShellActivity {
	#runs = $state<ActiveRun[]>([]);

	get runs(): readonly ActiveRun[] {
		return this.#runs;
	}

	get busy(): boolean {
		return this.#runs.length > 0;
	}

	/** Records a run as in flight. Idempotent on `runID`: a follower that
	 *  reconnects is the same run, and must not count twice. */
	begin(run: ActiveRun): void {
		if (this.#runs.some((existing) => existing.runID === run.runID)) return;
		this.#runs = [...this.#runs, run];
	}

	end(runID: string): void {
		this.#runs = this.#runs.filter((run) => run.runID !== runID);
	}

	/** Signing out, or switching vault, invalidates everything here. */
	clear(): void {
		this.#runs = [];
	}
}

export const shellActivity = new ShellActivity();

/**
 * Whether the browser thinks it can reach the network.
 *
 * `navigator.onLine` is a weak signal — it reports the link, not whether the
 * API answers — so this is only ever used to explain a failure, never to
 * pre-emptively block a request. A captive portal reports online and every
 * call still fails; that surfaces as an ordinary error, which is correct.
 */
class Connection {
	#online = $state(true);

	get online(): boolean {
		return this.#online;
	}

	/** Attaches the listeners and returns a teardown, for `$effect`. */
	listen(target: Pick<Window, 'addEventListener' | 'removeEventListener'>): () => void {
		const goOnline = () => (this.#online = true);
		const goOffline = () => (this.#online = false);
		target.addEventListener('online', goOnline);
		target.addEventListener('offline', goOffline);
		return () => {
			target.removeEventListener('online', goOnline);
			target.removeEventListener('offline', goOffline);
		};
	}

	/** Seeds from the browser. Separate from `listen` so a test can drive the
	 *  state without pretending to be a navigator. */
	sync(online: boolean): void {
		this.#online = online;
	}
}

export const connection = new Connection();

/**
 * Unread proactive messages, per conversation — the Chat badge.
 *
 * The rules (what counts, what a watermark is) are pure and live in
 * `#lib/chat/unread.ts`; this is the state they feed. Like the run registry
 * above it imports no session: whoever calls `refresh` hands it the inbox rows
 * and a way to load one thread, which is what keeps it testable without an API.
 *
 * Only proactive threads are ever fetched, and only when the inbox row moved
 * past the watermark — an idle poll costs the inbox request and nothing more.
 */
export interface UnreadStorage {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
}

export type ThreadLoader = (conversationID: string) => Promise<readonly UnreadMessageInput[]>;

const SEEN_KEY_PREFIX = 'lv.chat.seen.';
const PROACTIVE_THREADS_KEY = 'lv.chat.proactiveThreads';

function browserStorage(): UnreadStorage | null {
	try {
		return typeof localStorage === 'undefined' ? null : localStorage;
	} catch {
		// Blocked site data throws on the accessor itself.
		return null;
	}
}

class ChatUnread {
	#counts = $state<Record<string, number>>({});
	/** The thread on screen. Not reactive: nothing renders from it. */
	#viewing: string | null = null;
	/** `lastMessageAt` each thread had when it was last fetched, so an
	 *  unchanged row is not fetched again on every poll. */
	#checked = new Map<string, string>();
	#storage: () => UnreadStorage | null = browserStorage;

	get total(): number {
		let sum = 0;
		for (const count of Object.values(this.#counts)) sum += count;
		return sum;
	}

	countFor(conversationID: string): number {
		return this.#counts[conversationID] ?? 0;
	}

	/** For tests: swap `localStorage` for a fake, or `null` for none. */
	useStorage(storage: UnreadStorage | null): void {
		this.#storage = () => storage;
	}

	seenAt(conversationID: string): string | null {
		try {
			return this.#storage()?.getItem(SEEN_KEY_PREFIX + conversationID) ?? null;
		} catch {
			return null;
		}
	}

	knownThreads(): Set<string> {
		try {
			const raw = this.#storage()?.getItem(PROACTIVE_THREADS_KEY);
			const parsed: unknown = raw ? JSON.parse(raw) : [];
			return new Set(
				Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
			);
		} catch {
			return new Set();
		}
	}

	#write(key: string, value: string): void {
		try {
			this.#storage()?.setItem(key, value);
		} catch {
			// Private window or full quota: the badge just comes back next load.
		}
	}

	#setCount(conversationID: string, count: number): void {
		if ((this.#counts[conversationID] ?? 0) === count) return;
		const next = { ...this.#counts };
		if (count > 0) next[conversationID] = count;
		else delete next[conversationID];
		this.#counts = next;
	}

	/**
	 * Moves the watermark forward (never back) and clears the thread's badge.
	 * `proactive` remembers the thread by id, so renaming it away from
	 * "Hermie" does not stop the badge.
	 */
	markSeen(conversationID: string, at: string | null, { proactive = false } = {}): void {
		const next = laterOf(this.seenAt(conversationID), at);
		if (next) this.#write(SEEN_KEY_PREFIX + conversationID, next);
		if (proactive) {
			const known = this.knownThreads();
			if (!known.has(conversationID)) {
				known.add(conversationID);
				this.#write(PROACTIVE_THREADS_KEY, JSON.stringify([...known]));
			}
		}
		this.#setCount(conversationID, 0);
	}

	/** The thread now on screen, or `null` on leaving it. While a thread is
	 *  open its badge stays clear and polls move its watermark along. */
	view(conversationID: string | null): void {
		this.#viewing = conversationID;
		if (conversationID) this.#setCount(conversationID, 0);
	}

	async refresh(items: readonly InboxItemInput[], loadThread: ThreadLoader): Promise<void> {
		const known = this.knownThreads();
		const threads = items.filter((item) => isProactiveThread(item, known));
		const live = new Set(threads.map((item) => item.id));
		for (const id of Object.keys(this.#counts)) if (!live.has(id)) this.#setCount(id, 0);

		await Promise.all(
			threads.map(async (item) => {
				if (item.id === this.#viewing) {
					this.markSeen(item.id, item.lastMessageAt);
					return;
				}
				if (!changedSince(item.lastMessageAt, this.seenAt(item.id))) {
					this.#setCount(item.id, 0);
					return;
				}
				if (this.#checked.get(item.id) === item.lastMessageAt) return;
				let messages: readonly UnreadMessageInput[];
				try {
					messages = await loadThread(item.id);
				} catch {
					return; // Keep whatever the badge said; the next poll retries.
				}
				this.#checked.set(item.id, item.lastMessageAt);
				// Re-read after the await: the thread may have been opened meanwhile.
				const count =
					item.id === this.#viewing ? 0 : unreadProactiveCount(messages, this.seenAt(item.id));
				this.#setCount(item.id, count);
			})
		);
	}

	/** Signing out, or switching vault. Watermarks stay: they are per thread. */
	clear(): void {
		this.#counts = {};
		this.#checked.clear();
		this.#viewing = null;
	}
}

export const chatUnread = new ChatUnread();
