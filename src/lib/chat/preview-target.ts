/**
 * What the preview rail can show, and how each thing is addressed.
 *
 * One string addresses every target. That string is the tab identity, the
 * deep link (`?preview=`), and the dedupe key, so those three can never drift
 * apart — which is what happens when a pane keys on an object identity and
 * the link keys on something else.
 *
 * The desktop app does the same thing (its file tab id is `file:${url}`), but
 * carries Electron-only baggage — a preview kind, data URLs, filesystem
 * watching — that has no meaning in a browser or on a phone. Only the
 * addressing idea is ported.
 *
 * Keep this in step with the iOS `ChatPreviewTarget`: the address format is
 * one contract shared by both clients and by any link either of them emits.
 */

export type PreviewTarget =
	/** A harvested Hermes artifact. */
	| { kind: 'artifact'; id: string }
	/** A file in the user's vault, addressed by tenant-relative path. */
	| { kind: 'vaultFile'; path: string }
	/** An external page. Rendered as a link card, never auto-navigated into. */
	| { kind: 'url'; url: string }
	/** One persisted run event's output. No new storage: the row already exists. */
	| { kind: 'toolOutput'; runID: string; seq: number };

const SCHEME = 'lv://';

/** The address for a target. Stable, and safe to put in a query string. */
export function formatPreviewTarget(target: PreviewTarget): string {
	switch (target.kind) {
		case 'artifact':
			return `${SCHEME}artifact/${encodeURIComponent(target.id)}`;
		case 'vaultFile':
			// Path segments are encoded individually so the slashes survive as
			// structure and everything else is escaped.
			return `${SCHEME}vault/${target.path.split('/').map(encodeURIComponent).join('/')}`;
		case 'toolOutput':
			return `${SCHEME}run/${encodeURIComponent(target.runID)}/event/${target.seq}`;
		case 'url':
			// A URL is its own address. Wrapping it in the scheme would mean
			// two spellings for one thing and therefore two tabs for one page.
			return target.url;
	}
}

/**
 * Parses an address back into a target, or `null` if it is not one.
 *
 * Returns `null` rather than throwing because addresses arrive from query
 * strings and stored state, where a malformed value should open nothing
 * rather than break the page.
 */
export function parsePreviewTarget(address: string): PreviewTarget | null {
	if (!address) return null;

	if (!address.startsWith(SCHEME)) {
		// Only http(s) is treated as a previewable URL. Anything else could be
		// `javascript:` or `data:`, which must never reach a renderer.
		if (/^https?:\/\//i.test(address)) return { kind: 'url', url: address };
		return null;
	}

	const rest = address.slice(SCHEME.length);
	const segments = rest.split('/');

	if (segments[0] === 'artifact' && segments.length === 2 && segments[1]) {
		return { kind: 'artifact', id: decodeURIComponent(segments[1]) };
	}

	if (segments[0] === 'vault' && segments.length > 1) {
		const path = segments.slice(1).map(decodeURIComponent).join('/');
		if (!path) return null;
		return { kind: 'vaultFile', path };
	}

	if (segments[0] === 'run' && segments[2] === 'event' && segments.length === 4) {
		// `Number('')` is 0 and `Number.isInteger(0)` is true, so an address
		// ending in a bare slash would otherwise parse as event 0 and preview
		// the wrong row. Require digits explicitly.
		if (!/^\d+$/.test(segments[3])) return null;
		if (!segments[1]) return null;
		return { kind: 'toolOutput', runID: decodeURIComponent(segments[1]), seq: Number(segments[3]) };
	}

	return null;
}

/** A short label for a target, for a tab or a chip. */
export function previewLabel(target: PreviewTarget): string {
	switch (target.kind) {
		case 'artifact':
			return 'Artifact';
		case 'vaultFile':
			return target.path.split('/').filter(Boolean).pop() ?? target.path;
		case 'toolOutput':
			return 'Tool output';
		case 'url':
			try {
				return new URL(target.url).hostname;
			} catch {
				return target.url;
			}
	}
}
