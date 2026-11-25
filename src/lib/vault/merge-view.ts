/**
 * Backlog E5.2: the merge view shown when a save meets a newer version on the
 * server (412). One editor, still editable: the user's text is the document,
 * and wherever the server's text differs, the server's lines are drawn above
 * in red with two buttons, "Keep mine" and "Take theirs".
 *
 * `@codemirror/merge` is imported here and nowhere else, and this module is a
 * dynamic import from `MarkdownEditor`, made only when a conflict happens.
 */
import { unifiedMergeView } from '@codemirror/merge';
import type { Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

const LABELS = { accept: 'Keep mine', reject: 'Take theirs' } as const;

/** Drawn with the page's own tokens, so it sits in either theme. */
const theme = EditorView.theme({
	'.cm-deletedChunk': {
		backgroundColor: 'color-mix(in oklab, var(--destructive) 10%, transparent)',
		paddingLeft: '6px'
	},
	'.cm-deletedChunk .cm-deletedText': {
		backgroundColor: 'color-mix(in oklab, var(--destructive) 22%, transparent)'
	},
	'.cm-changedLine': {
		backgroundColor: 'color-mix(in oklab, var(--primary) 10%, transparent)'
	},
	'.cm-changedText': {
		background: 'color-mix(in oklab, var(--primary) 24%, transparent)'
	},
	'.cm-deletedChunk .cm-chunkButtons': {
		display: 'flex',
		gap: '0.375rem',
		justifyContent: 'flex-end',
		padding: '0.25rem 0.375rem 0 0'
	},
	'.cm-deletedChunk .cm-chunkButtons button': {
		font: 'inherit',
		fontFamily: 'var(--font-sans, system-ui, sans-serif)',
		fontSize: '0.75rem',
		lineHeight: '1.25rem',
		padding: '0 0.5rem',
		margin: '0',
		border: '1px solid var(--border)',
		borderRadius: '0.375rem',
		backgroundColor: 'var(--background)',
		color: 'var(--foreground)',
		cursor: 'pointer'
	}
});

/** The extension comparing the editor's text with `theirs`. */
export function conflictMerge(theirs: string): Extension {
	return [
		unifiedMergeView({
			original: theirs,
			gutter: false,
			// Fragments of a note rarely parse well on their own.
			syntaxHighlightDeletions: false,
			mergeControls: (type, action) => {
				const button = document.createElement('button');
				button.type = 'button';
				button.name = type;
				button.textContent = LABELS[type];
				button.addEventListener('mousedown', action);
				// A key press on the button arrives as a click with no mouse behind it.
				button.addEventListener('click', (event) => {
					if (event.detail === 0) action(event);
				});
				return button;
			}
		}),
		theme
	];
}
