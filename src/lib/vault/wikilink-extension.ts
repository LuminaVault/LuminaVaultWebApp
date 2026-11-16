/**
 * Backlog E5.3: the `[[` suggestion popup for the CodeMirror note editor.
 *
 * Not `@codemirror/autocomplete`: that package is ~22.6 KB gz and the total
 * client-JS ratchet had ~23 KB left (2026-11-16). This uses the tooltip the
 * editor already ships. Imported only from `MarkdownEditor`, which is itself
 * lazy, so no page pays for it until someone edits.
 *
 * Keys while open: ↑/↓ move, Enter or Tab accept, Escape closes.
 */
import { Prec, StateEffect, StateField, type Extension } from '@codemirror/state';
import {
	EditorView,
	ViewPlugin,
	keymap,
	showTooltip,
	type Tooltip,
	type ViewUpdate
} from '@codemirror/view';
import {
	completionText,
	headingsOf,
	rankHeadings,
	rankNotes,
	wikilinkContext,
	type NoteOption
} from './wikilink-complete';

export interface WikilinkSource {
	/** Vault paths matching `query` (a substring of the path; may be empty). */
	searchPaths(query: string): Promise<string[]>;
	/** A note's text, for its headings. */
	readNote(path: string): Promise<string>;
}

interface Option {
	label: string;
	detail: string;
	/** Replaces from `from` to the cursor. */
	insert: string;
}

interface Open {
	from: number;
	options: Option[];
	selected: number;
}

const setOpen = StateEffect.define<Open | null>();
const moveSelection = StateEffect.define<number>();

const openField = StateField.define<Open | null>({
	create: () => null,
	update(value, tr) {
		for (const e of tr.effects) {
			if (e.is(setOpen)) value = e.value;
			else if (e.is(moveSelection) && value) {
				const n = value.options.length;
				value = { ...value, selected: (value.selected + e.value + n) % n };
			}
		}
		// Typing moves the anchor; a stale list closes until the next fetch.
		if (value && tr.docChanged) value = { ...value, from: tr.changes.mapPos(value.from) };
		return value;
	},
	provide: (f) =>
		showTooltip.from(f, (open): Tooltip | null =>
			open && open.options.length > 0
				? { pos: open.from, above: false, strictSide: false, arrow: false, create: render }
				: null
		)
});

let listboxSeq = 0;

function render(view: EditorView) {
	const dom = document.createElement('ul');
	dom.className = 'cm-wikilink-list';
	dom.setAttribute('role', 'listbox');
	dom.setAttribute('aria-label', 'Link to a note');
	dom.id = `cm-wikilink-${++listboxSeq}`;
	const draw = () => {
		const open = view.state.field(openField);
		dom.replaceChildren();
		open?.options.forEach((opt, i) => {
			const li = document.createElement('li');
			li.id = `${dom.id}-${i}`;
			li.setAttribute('role', 'option');
			li.setAttribute('aria-selected', String(i === open.selected));
			const name = document.createElement('span');
			name.textContent = opt.label;
			li.appendChild(name);
			if (opt.detail) {
				const detail = document.createElement('span');
				detail.className = 'cm-wikilink-detail';
				detail.textContent = opt.detail;
				li.appendChild(detail);
			}
			// mousedown, not click: a click blurs the editor first.
			li.addEventListener('mousedown', (event) => {
				event.preventDefault();
				accept(view, i);
			});
			dom.appendChild(li);
		});
		const active = open ? `${dom.id}-${open.selected}` : '';
		view.contentDOM.setAttribute('aria-activedescendant', active);
		view.contentDOM.setAttribute('aria-controls', dom.id);
		dom.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
	};
	draw();
	return {
		dom,
		update: draw,
		destroy() {
			view.contentDOM.removeAttribute('aria-activedescendant');
			view.contentDOM.removeAttribute('aria-controls');
		}
	};
}

function accept(view: EditorView, index?: number): boolean {
	const open = view.state.field(openField);
	if (!open || open.options.length === 0) return false;
	const opt = open.options[index ?? open.selected];
	const head = view.state.selection.main.head;
	const line = view.state.doc.lineAt(head);
	// Either `]]` is added or the line already had it after the cursor: the
	// cursor ends after it in both cases.
	const insert = completionText(opt.insert, line.text.slice(head - line.from));
	view.dispatch({
		changes: { from: open.from, to: head, insert },
		selection: { anchor: open.from + opt.insert.length + 2 },
		effects: setOpen.of(null),
		userEvent: 'input.complete'
	});
	return true;
}

const navKeys = Prec.highest(
	keymap.of([
		{ key: 'ArrowDown', run: (v) => move(v, 1) },
		{ key: 'ArrowUp', run: (v) => move(v, -1) },
		{ key: 'Enter', run: (v) => accept(v) },
		{ key: 'Tab', run: (v) => accept(v) },
		{
			key: 'Escape',
			run: (v) => {
				if (!v.state.field(openField)) return false;
				v.dispatch({ effects: setOpen.of(null) });
				return true;
			}
		}
	])
);

function move(view: EditorView, by: number): boolean {
	const open = view.state.field(openField);
	if (!open || open.options.length === 0) return false;
	view.dispatch({ effects: moveSelection.of(by) });
	return true;
}

const DEBOUNCE_MS = 150;

function fetcher(source: WikilinkSource) {
	return ViewPlugin.fromClass(
		class {
			private timer: ReturnType<typeof setTimeout> | undefined;
			private seq = 0;
			/** Note path → its headings; a note's headings don't change mid-edit. */
			private headings = new Map<string, Promise<string[]>>();

			constructor(private view: EditorView) {}

			update(u: ViewUpdate) {
				if (!u.docChanged && !u.selectionSet) return;
				// Only typing opens the list; moving the cursor just closes it.
				const typed = u.transactions.some((tr) => tr.isUserEvent('input.type'));
				const sel = u.state.selection.main;
				const line = u.state.doc.lineAt(sel.head);
				const ctx = sel.empty ? wikilinkContext(line.text.slice(0, sel.head - line.from)) : null;
				clearTimeout(this.timer);
				const seq = ++this.seq;
				if (!ctx || (!typed && !u.state.field(openField))) {
					if (u.state.field(openField)) queueMicrotask(() => this.close(seq));
					return;
				}
				const from = line.from + ctx.start;
				this.timer = setTimeout(() => void this.load(seq, from, ctx), DEBOUNCE_MS);
			}

			private close(seq: number) {
				if (seq === this.seq && this.view.state.field(openField)) {
					this.view.dispatch({ effects: setOpen.of(null) });
				}
			}

			private async load(
				seq: number,
				from: number,
				ctx: NonNullable<ReturnType<typeof wikilinkContext>>
			) {
				let options: Option[];
				try {
					options =
						ctx.note === undefined
							? await this.notes(ctx.query)
							: await this.headingOptions(ctx.note, ctx.heading ?? '');
				} catch {
					options = [];
				}
				if (seq !== this.seq) return;
				this.view.dispatch({ effects: setOpen.of({ from, options, selected: 0 }) });
			}

			private async notes(query: string): Promise<Option[]> {
				const paths = await source.searchPaths(query.trim());
				return rankNotes(paths, query).map((o: NoteOption) => ({
					label: o.label,
					detail: o.detail,
					insert: o.label
				}));
			}

			private async headingOptions(note: string, prefix: string): Promise<Option[]> {
				const path = await this.resolve(note);
				if (!path) return [];
				let list = this.headings.get(path);
				if (!list) {
					list = source.readNote(path).then(headingsOf);
					list.catch(() => this.headings.delete(path));
					this.headings.set(path, list);
				}
				return rankHeadings(await list, prefix).map((h) => ({
					label: h,
					detail: '',
					insert: `${note}#${h}`
				}));
			}

			/** The note a link names: by path (`work/plan`) or by unique name. */
			private async resolve(note: string): Promise<string | null> {
				const name = note.trim();
				if (!name) return null;
				const tail = name.split('/').pop() ?? name;
				const paths = await source.searchPaths(tail);
				const exact = rankNotes(paths, tail, 50).filter(
					(o) => o.label.toLowerCase() === name.toLowerCase()
				);
				return exact.length === 1 ? exact[0].path : null;
			}

			destroy() {
				clearTimeout(this.timer);
				this.seq++;
			}
		}
	);
}

const theme = EditorView.baseTheme({
	'.cm-tooltip:has(> .cm-wikilink-list)': {
		border: '1px solid color-mix(in oklab, currentColor 15%, transparent)',
		borderRadius: '0.5rem',
		overflow: 'hidden',
		backgroundColor: 'var(--popover, Canvas)',
		color: 'var(--popover-foreground, CanvasText)'
	},
	'.cm-wikilink-list': {
		margin: 0,
		padding: '0.25rem',
		listStyle: 'none',
		maxHeight: '14rem',
		minWidth: '14rem',
		overflowY: 'auto',
		fontSize: '0.8125rem'
	},
	'.cm-wikilink-list > li': {
		display: 'flex',
		gap: '0.75rem',
		justifyContent: 'space-between',
		padding: '0.25rem 0.5rem',
		borderRadius: '0.25rem',
		cursor: 'pointer'
	},
	'.cm-wikilink-list > li[aria-selected="true"]': {
		backgroundColor: 'color-mix(in oklab, var(--primary, Highlight) 20%, transparent)'
	},
	'.cm-wikilink-detail': { opacity: 0.6 }
});

export function wikilinks(source: WikilinkSource): Extension {
	return [openField, navKeys, fetcher(source), theme];
}
