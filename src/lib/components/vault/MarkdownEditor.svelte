<script lang="ts">
	/**
	 * Backlog E5.2: a CodeMirror 6 markdown editor. Loaded on first use, so the
	 * vault page doesn't pay for it until someone edits. The document is set
	 * once at mount; `replaceText` swaps it later as one undoable edit.
	 *
	 * With `mergeWith` set (a save met a newer version, 412), the same editor
	 * also shows that other text against this one. See `merge-view.ts`.
	 */
	import { onMount } from 'svelte';
	import type { Annotation, Compartment } from '@codemirror/state';
	import type { EditorView } from '@codemirror/view';
	import type { ImageSink } from '#lib/vault/image-drop.js';
	import type { WikilinkSource } from '#lib/vault/wikilink-extension.js';

	interface Props {
		value: string;
		label: string;
		onChange: (text: string) => void;
		/** Cmd/Ctrl+S. */
		onSave: () => void;
		/** Backlog E5.3: `[[` suggestions. Off when absent. */
		links?: WikilinkSource;
		/** Takes pasted, dropped and picked images. Off when absent. */
		images?: ImageSink;
		/** The server's text to merge against, while a conflict is open. */
		mergeWith?: string;
		/** When true, shows raw Markdown syntax without live-preview hiding. */
		rawMode?: boolean;
	}

	let { value, label, onChange, onSave, links, images, mergeWith, rawMode = false }: Props = $props();

	let host: HTMLDivElement;
	let loading = $state(true);
	let view: EditorView | null = null;
	let mergeSlot: Compartment | null = null;
	let previewSlot: Compartment | null = null;
	let livePreviewFactory: (() => import('@codemirror/state').Extension) | null = null;
	let ownStep: Annotation<'before' | 'after' | 'full'> | null = null;

	/** Inserts text at the current cursor/selection as one undoable edit. */
	export function insertText(text: string) {
		if (!view) return;
		const sel = view.state.selection.main;
		view.dispatch({
			changes: { from: sel.from, to: sel.to, insert: text },
			selection: { anchor: sel.from + text.length },
			annotations: ownStep ?? undefined
		});
		view.focus();
	}

	/** Replaces the whole document. One history step: undo brings the old text back. */
	export function replaceText(text: string) {
		view?.dispatch({
			changes: { from: 0, to: view.state.doc.length, insert: text },
			// Not folded into the typing just before it.
			annotations: ownStep ?? undefined
		});
	}

	/** Images from a file picker, put where the cursor is. */
	export async function addImages(files: readonly File[]) {
		if (!view || !images || files.length === 0) return;
		const { insertImages } = await import('#lib/vault/image-drop.js');
		if (view) await insertImages(view, files, view.state.selection.main.head, images);
	}

	$effect(() => {
		const isRaw = rawMode;
		if (loading || !view || !previewSlot || !livePreviewFactory) return;
		view.dispatch({
			effects: previewSlot.reconfigure(isRaw ? [] : livePreviewFactory())
		});
	});

	// The merge view comes and goes with `mergeWith`. Its code is fetched the
	// first time a conflict happens, not with the editor.
	$effect(() => {
		const theirs = mergeWith;
		if (loading) return;
		let stale = false;
		void (async () => {
			const merge =
				theirs === undefined ? null : (await import('#lib/vault/merge-view.js')).conflictMerge;
			if (stale || !view || !mergeSlot) return;
			// Emptied first: the merge view keeps the text it was first given.
			view.dispatch({ effects: mergeSlot.reconfigure([]) });
			if (merge && theirs !== undefined) {
				view.dispatch({ effects: mergeSlot.reconfigure(merge(theirs)) });
			}
		})();
		return () => {
			stale = true;
		};
	});

	onMount(() => {
		let cancelled = false;
		// What had focus when the editor was asked for: usually nothing, as the
		// Edit button is gone by now.
		const focusedAtMount = document.activeElement;
		void (async () => {
			// The smallest useful set: CodeMirror's full `basicSetup` and
			// `lang-markdown` (which bundles the HTML, CSS and JS parsers for code
			// fences) cost ~200 KB gz against the bundle ratchet. The bare lezer
			// markdown parser (with GFM) is wrapped in a Language here instead.
			const [
				{ EditorView, keymap, drawSelection, highlightActiveLine },
				{ EditorState, Prec, Compartment },
				{ defaultKeymap, history, historyKeymap, indentWithTab, isolateHistory },
				{ Language, defineLanguageFacet, syntaxHighlighting, defaultHighlightStyle },
				{ parser, GFM },
				{ livePreview },
				linkSuggestions,
				imageSupport
			] = await Promise.all([
				import('@codemirror/view'),
				import('@codemirror/state'),
				import('@codemirror/commands'),
				import('@codemirror/language'),
				import('@lezer/markdown'),
				// Its own chunk: syntax hidden off the cursor's line, larger headings.
				import('#lib/vault/live-preview.js'),
				links ? import('#lib/vault/wikilink-extension.js') : Promise.resolve(null),
				images ? import('#lib/vault/image-drop.js') : Promise.resolve(null)
			]);
			if (cancelled) return;
			const theme = EditorView.theme({
				'&': { backgroundColor: 'transparent', color: 'inherit', fontSize: '0.96875rem', lineHeight: '1.65' },
				'.cm-content': {
					fontFamily: "var(--ds-font-sans, 'Inter', system-ui, -apple-system, sans-serif)",
					maxWidth: '68ch',
					caretColor: 'var(--ds-accent, currentColor)'
				},
				'.cm-activeLine': {
					backgroundColor: 'color-mix(in oklab, currentColor 4%, transparent)'
				},
				'&.cm-focused': { outline: 'none' },
				'.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
					backgroundColor: 'color-mix(in oklab, var(--ds-accent, var(--primary)) 26%, transparent)'
				}
			});
			mergeSlot = new Compartment();
			previewSlot = new Compartment();
			livePreviewFactory = livePreview;
			ownStep = isolateHistory.of('full');
			view = new EditorView({
				parent: host,
				state: EditorState.create({
					doc: value,
					extensions: [
						Prec.highest(
							keymap.of([
								{
									key: 'Mod-s',
									preventDefault: true,
									run: () => {
										onSave();
										return true;
									}
								}
							])
						),
						links && linkSuggestions ? linkSuggestions.wikilinks(links) : [],
						images && imageSupport ? imageSupport.imageDrop(images) : [],
						mergeSlot.of([]),
						history(),
						drawSelection(),
						highlightActiveLine(),
						keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
						new Language(defineLanguageFacet(), parser.configure([GFM]), [], 'markdown'),
						syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
						previewSlot.of(rawMode ? [] : livePreview()),
						EditorView.lineWrapping,
						theme,
						EditorView.contentAttributes.of({ 'aria-label': label }),
						EditorView.updateListener.of((update) => {
							if (update.docChanged) onChange(update.state.doc.toString());
						})
					]
				})
			});
			loading = false;
			// The code above arrives late (a first use, a slow connection), and the
			// user may be typing somewhere else by then: in the note's name, say.
			// Taking focus from there would end that field's edit half-typed and
			// put the rest of the keystrokes in the note. Focus is taken only when
			// it has not moved since the editor was asked for.
			const active = document.activeElement;
			if (
				!active ||
				active === document.body ||
				active === focusedAtMount ||
				host.contains(active)
			) {
				view.focus();
			}
		})();
		return () => {
			cancelled = true;
			view?.destroy();
			view = null;
		};
	});
</script>

{#if loading}
	<p class="text-muted-foreground p-2 text-sm">Loading editor…</p>
{/if}
<div bind:this={host} class="min-h-[24rem]" data-testid="note-editor"></div>
