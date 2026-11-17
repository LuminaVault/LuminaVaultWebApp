/**
 * State for the chat preview rail.
 *
 * The rule this file exists to enforce, from the desktop design contract:
 * **a tool producing something must not open a pane, move focus, or
 * navigate.** Surfacing an affordance is fine; acting on the user's behalf is
 * not. A rail that opens itself mid-answer steals the reader's place in the
 * transcript, and it does so exactly when they are most likely to be reading.
 *
 * The desktop app states that rule in prose because its setter conflates the
 * two actions — its "set target" call shows the tab as a side effect, so the
 * only thing stopping an accidental open is that nobody wrote the line. Here
 * the two are separate functions and only one of them can open the rail:
 *
 *   registerCandidate()  never opens. Makes an affordance available.
 *   open()               opens. Only ever from a user gesture or a deep link.
 *
 * That turns a convention into something a test can hold: feed a completed
 * tool through the reducer and assert the rail is still closed.
 */
import { browser } from '$app/env';

import {
	formatPreviewTarget,
	parsePreviewTarget,
	type PreviewTarget
} from '#lib/chat/preview-target.js';

const OPEN_KEY = 'lv.chat.preview.open';
const WIDTH_KEY = 'lv.chat.preview.width';

/** Discrete widths instead of a drag handle. The desktop rail derives its
 *  width from a clamp too — the handle is not what makes it good — and a
 *  resizable split would have to re-derive the chat layout's existing
 *  sticky composer and viewport-height maths. */
export const PREVIEW_WIDTHS = ['narrow', 'medium', 'wide'] as const;
export type PreviewWidth = (typeof PREVIEW_WIDTHS)[number];

function isPreviewWidth(value: string): value is PreviewWidth {
	return (PREVIEW_WIDTHS as readonly string[]).includes(value);
}

function readStored(key: string): string | null {
	// Storage is unavailable in private windows and can throw rather than
	// return null, so every access is guarded and the rail works without it.
	if (!browser) return null;
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

function writeStored(key: string, value: string): void {
	if (!browser) return;
	try {
		localStorage.setItem(key, value);
	} catch {
		/* per-viewer convenience only; losing it changes nothing that matters */
	}
}

export class PreviewStore {
	/** Whether the rail is showing. Only `open()`/`close()`/`toggle()` move this. */
	isOpen = $state(false);
	/** What the rail is showing. */
	target = $state<PreviewTarget | null>(null);
	width = $state<PreviewWidth>('medium');

	/** Offered but not shown: chips on tool rows, cards in the artifact strip.
	 *  Newest first, deduped by address, capped so a long run cannot grow it
	 *  without bound. */
	candidates = $state<PreviewTarget[]>([]);

	private static readonly maxCandidates = 24;

	constructor() {
		const storedWidth = readStored(WIDTH_KEY);
		if (storedWidth && isPreviewWidth(storedWidth)) this.width = storedWidth;
		// The open flag is restored, but only as a preference — it opens the
		// rail empty, not onto whatever was last shown, because a stale target
		// from a previous conversation is worse than no target.
		this.isOpen = readStored(OPEN_KEY) === '1';
	}

	/**
	 * Note that something is previewable. **Never opens the rail.**
	 *
	 * Called from event reducers: a tool completing, an artifact being
	 * harvested, a link being saved. If you are reaching for this to make the
	 * rail appear, you want `open()` — and you should be in a click handler.
	 */
	registerCandidate(target: PreviewTarget): void {
		const address = formatPreviewTarget(target);
		if (this.candidates.some((item) => formatPreviewTarget(item) === address)) return;
		this.candidates = [target, ...this.candidates].slice(0, PreviewStore.maxCandidates);
	}

	/** Show a target. Only from a user gesture or a `?preview=` deep link. */
	open(target: PreviewTarget): void {
		this.target = target;
		this.isOpen = true;
		writeStored(OPEN_KEY, '1');
	}

	/** Open from a deep link. `null` and unparseable addresses do nothing,
	 *  so a stale or hand-edited link lands on the conversation rather than
	 *  an error. */
	openAddress(address: string | null | undefined): boolean {
		if (!address) return false;
		const target = parsePreviewTarget(address);
		if (!target) return false;
		this.open(target);
		return true;
	}

	close(): void {
		this.isOpen = false;
		writeStored(OPEN_KEY, '0');
	}

	toggle(): void {
		if (this.isOpen) this.close();
		else if (this.target) this.open(this.target);
	}

	setWidth(width: PreviewWidth): void {
		this.width = width;
		writeStored(WIDTH_KEY, width);
	}

	/** Clear everything when the conversation changes. Candidates belong to
	 *  the conversation that produced them; carrying them across would offer
	 *  a preview of someone else's turn. */
	reset(): void {
		this.candidates = [];
		this.target = null;
	}

	/** The address for the current target, for building a shareable link. */
	get address(): string | null {
		return this.target ? formatPreviewTarget(this.target) : null;
	}
}
