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
