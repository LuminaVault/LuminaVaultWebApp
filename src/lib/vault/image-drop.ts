/**
 * Pasting and dropping images in the note editor. Imported only from
 * `MarkdownEditor`, which is itself lazy.
 *
 * While an image uploads, a marker shows where it will go. The marker is not
 * text: autosave runs meanwhile, and a note must never be saved with
 * "Uploading…" in it. It moves with the edits made around it.
 */
import { StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';

export interface ImageSink {
	/** Stores the image and answers with the text to insert, or null on failure. */
	add(file: File): Promise<string | null>;
}

class Marker extends WidgetType {
	constructor(readonly id: object) {
		super();
	}
	override eq(other: Marker) {
		return other.id === this.id;
	}
	override toDOM() {
		const span = document.createElement('span');
		span.className = 'cm-image-uploading';
		span.textContent = 'Adding image…';
		return span;
	}
}

const startUpload = StateEffect.define<{ id: object; at: number }>();
const endUpload = StateEffect.define<object>();

const markers = StateField.define<DecorationSet>({
	create: () => Decoration.none,
	update(set, tr) {
		let next = set.map(tr.changes);
		for (const effect of tr.effects) {
			if (effect.is(startUpload)) {
				const { id, at } = effect.value;
				const marker = Decoration.widget({ widget: new Marker(id), side: 1, id });
				next = next.update({ add: [marker.range(at)], sort: true });
			} else if (effect.is(endUpload)) {
				next = next.update({ filter: (_from, _to, value) => !isMarker(value, effect.value) });
			}
		}
		return next;
	},
	provide: (field) => EditorView.decorations.from(field)
});

/** Which upload a marker stands for; `spec` is untyped in CodeMirror. */
function isMarker(value: Decoration, id: object): boolean {
	const spec: unknown = value.spec;
	return typeof spec === 'object' && spec !== null && 'id' in spec && spec.id === id;
}

function markerAt(view: EditorView, id: object): number | null {
	const cursor = view.state.field(markers).iter();
	while (cursor.value) {
		if (isMarker(cursor.value, id)) return cursor.from;
		cursor.next();
	}
	return null;
}

/** Uploads `files` one after another and writes each into the note at `at`. */
export async function insertImages(
	view: EditorView,
	files: readonly File[],
	at: number,
	sink: ImageSink
): Promise<void> {
	const id = {};
	view.dispatch({ effects: startUpload.of({ id, at }) });
	const added: string[] = [];
	for (const file of files) {
		const text = await sink.add(file);
		if (text) added.push(text);
	}
	// The editor may be gone by now; then there is no document to write to.
	if (!view.dom.isConnected) return;
	const from = markerAt(view, id) ?? view.state.doc.length;
	view.dispatch({
		changes: added.length > 0 ? { from, insert: added.join('\n') } : undefined,
		effects: endUpload.of(id),
		userEvent: 'input.paste'
	});
}

function imagesIn(data: DataTransfer | null): File[] {
	return [...(data?.files ?? [])].filter(
		(file) => file.type.startsWith('image/') || /\.hei[cf]$/i.test(file.name)
	);
}

export function imageDrop(sink: ImageSink): Extension {
	return [
		markers,
		EditorView.baseTheme({
			'.cm-image-uploading': { opacity: '0.6', fontStyle: 'italic', padding: '0 0.25em' }
		}),
		EditorView.domEventHandlers({
			paste(event, view) {
				const files = imagesIn(event.clipboardData);
				// Text copied from a spreadsheet or a word processor comes with a
				// picture of itself. The text is what was meant.
				if (files.length === 0 || event.clipboardData?.getData('text/plain')) return false;
				event.preventDefault();
				const { from, to } = view.state.selection.main;
				if (from !== to) view.dispatch({ changes: { from, to } });
				void insertImages(view, files, from, sink);
				return true;
			},
			drop(event, view) {
				const files = imagesIn(event.dataTransfer);
				if (files.length === 0) return false;
				event.preventDefault();
				const at = view.posAtCoords({ x: event.clientX, y: event.clientY });
				void insertImages(view, files, at ?? view.state.selection.main.head, sink);
				return true;
			}
		})
	];
}
