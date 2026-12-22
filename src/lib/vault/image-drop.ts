/**
 * Pasting and dropping images in the note editor. Imported only from
 * `MarkdownEditor`, which is itself lazy.
 *
 * While an image uploads, a marker shows where it will go. The marker is not
 * text: autosave runs meanwhile, and a note must never be saved with
 * "Uploading…" in it. It moves with the edits made around it.
 */
import { StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';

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

interface Pending {
	id: object;
	at: number;
}

const startUpload = StateEffect.define<Pending>();
const endUpload = StateEffect.define<object>();

/**
 * Where each upload will be written. Positions, not a decoration set: that
 * drops a widget when an edit covers it ("Take theirs" replaces everything),
 * and the image would then have nowhere to go.
 */
const pending = StateField.define<readonly Pending[]>({
	create: () => [],
	update(list, tr) {
		let next = tr.docChanged
			? list.map(({ id, at }) => ({ id, at: tr.changes.mapPos(at, 1) }))
			: list;
		for (const effect of tr.effects) {
			if (effect.is(startUpload)) next = next.concat(effect.value);
			else if (effect.is(endUpload)) next = next.filter(({ id }) => id !== effect.value);
		}
		return next;
	},
	provide: (field) =>
		EditorView.decorations.from(field, (list) =>
			Decoration.set(
				list.map(({ id, at }) => Decoration.widget({ widget: new Marker(id), side: 1 }).range(at)),
				true
			)
		)
});

/** Uploads `files` one after another and writes them into the note at `at`. */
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
		// The editor is gone: another note, or another vault, is open by now.
		if (!view.dom.isConnected) return;
		const text = await sink.add(file);
		if (text) added.push(text);
	}
	if (!view.dom.isConnected) return;
	const from = view.state.field(pending).find((upload) => upload.id === id)?.at ?? at;
	const insert = added.join('\n');
	const { main } = view.state.selection;
	view.dispatch({
		changes: { from, insert },
		// A cursor waiting at the marker goes after the image, so the next
		// picture or word follows it.
		selection: main.empty && main.head === from ? { anchor: from + insert.length } : undefined,
		effects: endUpload.of(id),
		userEvent: 'input.paste'
	});
}

function imagesIn(data: DataTransfer | null): File[] {
	return [...(data?.files ?? [])].filter(
		(file) => file.type.startsWith('image/') || /\.hei[cf]$/i.test(file.name)
	);
}

/**
 * Text copied from a spreadsheet or a word processor comes with a picture of
 * itself, and the text is what was meant. An image file copied in Finder comes
 * with its name as plain text only.
 */
function isRichText(data: DataTransfer | null): boolean {
	return Boolean(
		data?.getData('text/plain') && (data.getData('text/html') || data.getData('text/rtf'))
	);
}

export function imageDrop(sink: ImageSink): Extension {
	return [
		pending,
		EditorView.baseTheme({
			'.cm-image-uploading': { opacity: '0.6', fontStyle: 'italic', padding: '0 0.25em' }
		}),
		EditorView.domEventHandlers({
			paste(event, view) {
				const files = imagesIn(event.clipboardData);
				if (files.length === 0 || isRichText(event.clipboardData)) return false;
				event.preventDefault();
				// After a selection, not over it: the upload can still fail, and
				// the text would be gone.
				void insertImages(view, files, view.state.selection.main.to, sink);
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
