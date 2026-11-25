/**
 * Backlog E5.2: live preview for the CodeMirror note editor.
 *
 * Markdown syntax is hidden on every line the cursor is not on, and dimmed on
 * the line it is on: a heading's `#`, the markers around emphasis, strong,
 * strikethrough and inline code, and the `[`…`](url)` around a link's text.
 * Headings are set larger. The text itself is never changed, only how it is
 * drawn, so what is saved is exactly what was typed.
 *
 * Left alone on purpose: `[[wikilinks]]`, `[ref][label]` links and task
 * boxes (the parser reports all three as a `Link` or `Task` with no URL),
 * images, and everything inside a code block.
 *
 * Nothing here animates, so there is nothing to switch off for reduced
 * motion. Colours come from the page's own tokens, so both themes work.
 *
 * Imported only from `MarkdownEditor`, through a dynamic import: it is its
 * own chunk, fetched when the editor opens.
 */
import { syntaxTree } from '@codemirror/language';
import type { EditorState, Extension, Range } from '@codemirror/state';
import {
	Decoration,
	EditorView,
	ViewPlugin,
	type DecorationSet,
	type ViewUpdate
} from '@codemirror/view';

export type PreviewKind =
	/** Not drawn at all. */
	| 'hide'
	/** Drawn, but quieter: syntax on the line being edited. */
	| 'dim'
	/** A whole heading line; `level` says which. */
	| 'heading'
	/** The text of a link. */
	| 'link'
	/** The text of inline code. */
	| 'code';

export interface PreviewRange {
	kind: PreviewKind;
	from: number;
	/** Equal to `from` for `heading`, which decorates the line. */
	to: number;
	level?: number;
}

const HEADING = /^(?:ATX|Setext)Heading([1-6])$/;
const INLINE_MARKS = new Set(['EmphasisMark', 'StrikethroughMark']);
const CODE_BLOCKS = new Set(['FencedCode', 'CodeBlock', 'HTMLBlock', 'CommentBlock']);

/** The lines a selection touches: syntax stays visible on these. */
function activeLines(state: EditorState): Set<number> {
	const lines = new Set<number>();
	for (const range of state.selection.ranges) {
		const last = state.doc.lineAt(range.to).number;
		for (let n = state.doc.lineAt(range.from).number; n <= last; n++) lines.add(n);
	}
	return lines;
}

/**
 * What to draw differently between `from` and `to`. Pure, so it can be
 * tested without a browser: it reads the state's syntax tree and selection.
 */
export function previewRanges(state: EditorState, from = 0, to = state.doc.length): PreviewRange[] {
	const out: PreviewRange[] = [];
	const active = activeLines(state);
	const doc = state.doc;

	/** Hides `[a, b)` off the cursor's lines, dims it on them. */
	const syntax = (a: number, b: number) => {
		if (a >= b) return;
		const line = doc.lineAt(a);
		// A replaced range may not cross a line break.
		if (b > line.to) return;
		out.push({ kind: active.has(line.number) ? 'dim' : 'hide', from: a, to: b });
	};

	syntaxTree(state).iterate({
		from,
		to,
		enter(node) {
			if (CODE_BLOCKS.has(node.name)) return false;

			const heading = HEADING.exec(node.name);
			if (heading) {
				const level = Number(heading[1]);
				const setext = node.name.startsWith('Setext');
				const first = doc.lineAt(node.from);
				let lastTextLine = first.number;
				for (let child = node.node.firstChild; child; child = child.nextSibling) {
					if (child.name !== 'HeaderMark') continue;
					if (setext) {
						// The `===` line: it is a line of its own, so it is dimmed, not
						// removed, and the heading is the lines above it.
						lastTextLine = doc.lineAt(child.from).number - 1;
						out.push({ kind: 'dim', from: child.from, to: child.to });
					} else if (child.from === node.from) {
						// `## ` with the space after it.
						let end = child.to;
						while (end < first.to && /[ \t]/.test(doc.sliceString(end, end + 1))) end++;
						syntax(child.from, end);
					} else {
						// A closing ` ##`, with the space before it.
						let start = child.from;
						while (start > node.from && /[ \t]/.test(doc.sliceString(start - 1, start))) start--;
						syntax(start, child.to);
					}
				}
				for (let n = first.number; n <= Math.max(first.number, lastTextLine); n++) {
					const at = doc.line(n).from;
					out.push({ kind: 'heading', from: at, to: at, level });
				}
				return;
			}

			if (INLINE_MARKS.has(node.name)) {
				syntax(node.from, node.to);
				return;
			}

			if (node.name === 'InlineCode') {
				const open = node.node.firstChild;
				const close = node.node.lastChild;
				if (open && close && open !== close && open.name === 'CodeMark') {
					syntax(open.from, open.to);
					syntax(close.from, close.to);
					if (open.to < close.from) out.push({ kind: 'code', from: open.to, to: close.from });
				}
				return false;
			}

			if (node.name === 'QuoteMark') {
				out.push({ kind: 'dim', from: node.from, to: node.to });
				return;
			}

			if (node.name === 'Image') return false;

			if (node.name === 'Link') {
				// Only `[text](url)`. A wikilink's inner `[note]`, a `[ref][label]`
				// link and a bare `[word]` are Links with no URL; their brackets
				// are the text.
				const open = node.node.firstChild;
				const url = node.node.getChild('URL');
				let close = open?.nextSibling ?? null;
				while (close && close.name !== 'LinkMark') close = close.nextSibling;
				if (!open || !url || !close || open.name !== 'LinkMark') return;
				if (close.from <= open.to || url.from < close.to) return;
				if (doc.lineAt(node.from).number !== doc.lineAt(node.to).number) return;
				syntax(open.from, open.to);
				syntax(close.from, node.to);
				out.push({ kind: 'link', from: open.to, to: close.from });
			}
		}
	});
	return out;
}

const hidden = Decoration.replace({});
const dimmed = Decoration.mark({ class: 'cm-lp-dim' });
const link = Decoration.mark({ class: 'cm-lp-link' });
const code = Decoration.mark({ class: 'cm-lp-code' });
const headings = [1, 2, 3, 4, 5, 6].map((level) =>
	Decoration.line({ class: `cm-lp-heading cm-lp-h${level}` })
);

function decorate(view: EditorView): DecorationSet {
	const ranges: Range<Decoration>[] = [];
	for (const visible of view.visibleRanges) {
		for (const r of previewRanges(view.state, visible.from, visible.to)) {
			if (r.kind === 'heading') ranges.push(headings[(r.level ?? 1) - 1].range(r.from));
			else if (r.kind === 'hide') ranges.push(hidden.range(r.from, r.to));
			else if (r.kind === 'dim') ranges.push(dimmed.range(r.from, r.to));
			else if (r.kind === 'link') ranges.push(link.range(r.from, r.to));
			else ranges.push(code.range(r.from, r.to));
		}
	}
	return Decoration.set(ranges, true);
}

const plugin = ViewPlugin.fromClass(
	class {
		decorations: DecorationSet;
		constructor(view: EditorView) {
			this.decorations = decorate(view);
		}
		update(update: ViewUpdate) {
			if (
				update.docChanged ||
				update.viewportChanged ||
				update.selectionSet ||
				syntaxTree(update.startState) !== syntaxTree(update.state)
			) {
				this.decorations = decorate(update.view);
			}
		}
	},
	{ decorations: (value) => value.decorations }
);

const theme = EditorView.baseTheme({
	'.cm-lp-dim': { opacity: '0.45' },
	'.cm-lp-heading': { fontWeight: '600', lineHeight: '1.3' },
	// The stock highlight style underlines headings; at these sizes the size
	// is the cue.
	'.cm-lp-heading span': { textDecoration: 'none' },
	'.cm-lp-h1': { fontSize: '1.6em' },
	'.cm-lp-h2': { fontSize: '1.35em' },
	'.cm-lp-h3': { fontSize: '1.15em' },
	'.cm-lp-link, .cm-lp-heading .cm-lp-link': {
		color: 'var(--primary)',
		textDecoration: 'underline',
		textUnderlineOffset: '2px'
	},
	'.cm-lp-link span': { color: 'inherit' },
	'.cm-lp-code': {
		backgroundColor: 'color-mix(in oklab, currentColor 8%, transparent)',
		borderRadius: '0.25rem',
		padding: '0.05em 0.25em'
	}
});

/** The live-preview extension: decorations plus the styles they need. */
export function livePreview(): Extension {
	return [plugin, theme];
}
