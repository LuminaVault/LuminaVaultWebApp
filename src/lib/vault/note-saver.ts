/**
 * Backlog E5.2: the save queue behind the note editor, apart from the
 * component so it can be tested against a server that answers late.
 *
 * It owns one note (`path` never changes) and outlives the panel that made
 * it: a save sent on the way out, or still in flight then, finishes here.
 * The rules it keeps:
 *
 *  - one PUT at a time. Every caller waits for the one in flight and looks
 *    again afterwards, so two saves never carry the same `If-Match`;
 *  - nothing typed is dropped. Once the panel is gone, a save that fails for
 *    any reason hands the text to `keepCopy`;
 *  - a save that failed can be sent again: by hand, when the browser comes
 *    back online, and by itself after a pause when the failure looks
 *    temporary.
 */
import type { ApiClient } from '#lib/api/client.js';
import { apiErrorMessage, isAPIError } from '#lib/api/errors.js';
import {
	AUTOSAVE_DELAY_MS,
	loadServerVersion,
	NoteConflictError,
	saveNote,
	savedBody,
	type SaveResult,
	sha256Hex
} from './editor.js';

export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'conflict' | 'error';

/** What the panel shows. A new object on every change. */
export interface NoteSaverView {
	status: SaveStatus;
	errorMessage: string | null;
	/** The server's text while a conflict is open and it could be loaded. */
	theirs: string | null;
	/** This side's text when the conflict opened, to tell "mine" from "merged". */
	mineAtConflict: string;
	/**
	 * The other version can't be compared (it would not load, or the server
	 * refused a save made against the very version it just served), so keeping
	 * this one replaces it without a check, as the only way left to save.
	 */
	unchecked: boolean;
	loadingTheirs: boolean;
}

export interface NoteSaverOptions {
	api: Pick<ApiClient, 'request' | 'requestText'>;
	path: string;
	initialText: string;
	onView: (view: NoteSaverView) => void;
	/** The text now on the server, and its hash. Still called after `dispose`. */
	onSaved: (text: string, sha256: string) => void;
	/**
	 * Keeps `text` somewhere else once the panel is gone and it could not be
	 * saved to the note. Must not reject.
	 */
	keepCopy: (text: string) => Promise<void>;
}

const RETRY_BASE_MS = 5_000;
const RETRY_MAX_MS = 60_000;
/** After this many failures in a row the retries stop; Save still works. */
export const RETRY_LIMIT = 6;

/**
 * How long to wait before sending a failed save again, or null when sending
 * the same thing again cannot help (a 400, a 404, a 413: the server has
 * answered, and the answer will not change).
 */
export function retryDelayMs(err: unknown, attempt: number): number | null {
	if (attempt >= RETRY_LIMIT || !isAPIError(err)) return null;
	const backoff = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** attempt);
	if (err.kind === 'networkFailure') return backoff;
	if (err.kind === 'rateLimited') {
		return err.retryAfter ? Math.min(RETRY_MAX_MS, err.retryAfter * 1000) : backoff;
	}
	if (err.kind === 'httpError' && err.statusCode >= 500) return backoff;
	return null;
}

export class NoteSaver {
	readonly path: string;
	private readonly options: NoteSaverOptions;
	private text: string;
	private savedText: string;
	private baseSha: string | null = null;
	private readonly ready: Promise<void>;
	view: NoteSaverView = {
		status: 'saved',
		errorMessage: null,
		theirs: null,
		mineAtConflict: '',
		unchecked: false,
		loadingTheirs: false
	};
	private timer: ReturnType<typeof setTimeout> | null = null;
	private inFlight: Promise<void> | null = null;
	private disposed = false;
	private failures = 0;
	/**
	 * The last text that may be on the server without this side knowing its
	 * hash: a save whose answer never arrived. If the next save is refused and
	 * the server turns out to hold exactly this, it is this panel's own write.
	 */
	private maybeWritten: string | null = null;
	/** The text `keepCopy` was given after the panel went away. */
	private kept: string | null = null;

	constructor(options: NoteSaverOptions) {
		this.options = options;
		this.path = options.path;
		this.text = options.initialText;
		this.savedText = options.initialText;
		this.ready = this.hashInitial();
	}

	/** `If-Match` for the first save: the hash of the text the panel opened with. */
	private async hashInitial() {
		this.baseSha ??= await sha256Hex(this.savedText);
	}

	get status(): SaveStatus {
		return this.view.status;
	}

	/** Whether there is text here that the server does not have. */
	get unsaved(): boolean {
		return this.text !== this.savedText;
	}

	private set(patch: Partial<NoteSaverView>) {
		this.view = { ...this.view, ...patch };
		this.options.onView(this.view);
	}

	private clearTimer() {
		if (this.timer) clearTimeout(this.timer);
		this.timer = null;
	}

	private schedule(delay: number) {
		this.clearTimer();
		if (this.disposed) return;
		this.timer = setTimeout(() => void this.save(), delay);
	}

	/** The editor's text changed. */
	changed(next: string) {
		this.text = next;
		if (this.view.status === 'conflict') return;
		this.set({ status: this.unsaved ? 'dirty' : 'saved', errorMessage: null });
		this.schedule(AUTOSAVE_DELAY_MS);
	}

	/** The browser is back online: send what a failed save left behind. */
	retryNow() {
		if (this.view.status === 'error') void this.save();
	}

	/**
	 * `resolve` is the user's answer to a conflict: save what is in the editor
	 * (theirs kept, or merged) over the version it was compared with.
	 */
	async save(resolve = false): Promise<void> {
		this.clearTimer();
		await this.ready;
		// `while`, not `if`: with two callers waiting on the same save, the first
		// to wake sends the next one, and the second has to wait for that too.
		// Nothing below awaits before `inFlight` is set again.
		while (this.inFlight) await this.inFlight;
		if (this.view.status === 'conflict' && !resolve) return;
		if (!this.unsaved && !resolve) return;
		// The save queued on the way out, behind one that has since failed with
		// this same text and handed it to `keepCopy`: once is enough.
		if (this.disposed && this.text === this.kept) return;
		const sending = this.text;
		const match = resolve && this.view.unchecked ? null : this.baseSha;
		this.set({ status: 'saving', errorMessage: null });
		const run: Promise<void> = this.send(sending, match, resolve).finally(() => {
			if (this.inFlight === run) this.inFlight = null;
		});
		this.inFlight = run;
		await run;
	}

	private async send(sending: string, match: string | null, resolve: boolean): Promise<void> {
		let result: SaveResult;
		try {
			result = await saveNote(this.options.api, { path: this.path }, sending, match);
		} catch (err) {
			const conflict = err instanceof NoteConflictError;
			// A refused save wrote nothing; any other failure may have.
			if (!conflict) this.maybeWritten = sending;
			if (this.disposed) {
				// The save made on the way out (or one in flight then) failed, and
				// there is no panel left to say so or to try again. Whatever the
				// reason (a newer version, no network, a server error), the text is
				// kept as a note of its own, not dropped. When newer text is still
				// queued behind this save, that save decides instead.
				if (this.text === sending) {
					this.set({ status: conflict ? 'conflict' : 'error' });
					this.kept = sending;
					await this.options.keepCopy(sending);
				}
				return;
			}
			if (conflict) {
				await this.openConflict(match);
				return;
			}
			const errorMessage = isAPIError(err)
				? apiErrorMessage(err)
				: err instanceof Error
					? err.message
					: 'Could not save.';
			if (resolve) {
				// Still a conflict, with the same buttons to press again.
				this.set({ status: 'conflict', errorMessage });
				return;
			}
			this.set({ status: 'error', errorMessage });
			const delay = retryDelayMs(err, this.failures++);
			if (delay !== null) this.schedule(delay);
			return;
		}
		this.baseSha = result.sha256;
		this.savedText = sending;
		this.maybeWritten = null;
		this.failures = 0;
		this.set({ theirs: null, unchecked: false, status: this.unsaved ? 'dirty' : 'saved' });
		this.options.onSaved(savedBody(sending), result.sha256);
		if (this.unsaved) this.schedule(AUTOSAVE_DELAY_MS);
	}

	/**
	 * Loads the server's version and shows it against this one. `sentSha` is
	 * the `If-Match` the refused save carried.
	 */
	async openConflict(sentSha: string | null): Promise<void> {
		this.clearTimer();
		this.set({ status: 'conflict', errorMessage: null, loadingTheirs: true });
		const firstRound = this.view.theirs === null;
		try {
			const server = await loadServerVersion(this.options.api, { path: this.path });
			// Gone while it loaded: `dispose` has already kept this text.
			if (this.disposed) return;
			if (server.text === savedBody(this.text)) {
				// Both sides ended up with the same text: nothing to choose.
				this.baseSha = server.sha256;
				this.savedText = this.text;
				this.maybeWritten = null;
				this.set({ theirs: null, unchecked: false, status: 'saved' });
				this.options.onSaved(server.text, server.sha256);
				return;
			}
			if (
				this.maybeWritten !== null &&
				sentSha !== server.sha256 &&
				server.text === savedBody(this.maybeWritten)
			) {
				// The "other" version is the one this panel sent earlier and never
				// got an answer for. Nobody else wrote: carry on from it.
				this.baseSha = server.sha256;
				this.savedText = this.maybeWritten;
				this.maybeWritten = null;
				this.set({ theirs: null, unchecked: false, status: 'dirty' });
				this.options.onSaved(server.text, server.sha256);
				this.schedule(0);
				return;
			}
			this.baseSha = server.sha256;
			this.set({
				unchecked: sentSha !== null && sentSha === server.sha256,
				mineAtConflict: firstRound ? this.text : this.view.mineAtConflict,
				theirs: server.text
			});
		} catch {
			this.set({ theirs: null, unchecked: true });
		} finally {
			this.set({ loadingTheirs: false });
		}
	}

	/**
	 * The user took the server's version. Returns it for the caller to put in
	 * the editor (null when there is none loaded).
	 */
	takeTheirs(): string | null {
		const server = this.view.theirs;
		// Set together with `theirs`, and of the same version.
		const sha256 = this.baseSha;
		if (server === null || sha256 === null) return null;
		this.savedText = server;
		this.text = server;
		this.set({ theirs: null, unchecked: false, status: 'saved' });
		this.options.onSaved(server, sha256);
		return server;
	}

	/**
	 * The panel is going away (another note was opened, or the page left).
	 * What was typed is still saved; with a conflict open there is nobody left
	 * to choose, and neither version may be dropped, so this one becomes a
	 * note of its own.
	 */
	dispose() {
		this.disposed = true;
		this.clearTimer();
		if (!this.unsaved) return;
		if (this.view.status !== 'conflict') void this.save();
		else if (this.text !== this.view.theirs) {
			this.kept = this.text;
			void this.options.keepCopy(this.text);
		}
	}
}
