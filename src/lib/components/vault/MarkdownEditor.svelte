<script lang="ts">
	/**
	 * Backlog E5.2: a CodeMirror 6 markdown editor. Loaded on first use, so the
	 * vault page doesn't pay for it until someone edits. The document is set
	 * once at mount; to replace it (after "load theirs"), re-key the component.
	 */
	import { onMount } from 'svelte';
	import type { EditorView } from '@codemirror/view';
	import type { WikilinkSource } from '#lib/vault/wikilink-extension.js';

	interface Props {
		value: string;
		label: string;
		onChange: (text: string) => void;
		/** Cmd/Ctrl+S. */
		onSave: () => void;
		/** Backlog E5.3: `[[` suggestions. Off when absent. */
		links?: WikilinkSource;
	}

	let { value, label, onChange, onSave, links }: Props = $props();

	let host: HTMLDivElement;
	let loading = $state(true);

	onMount(() => {
		let view: EditorView | null = null;
		let cancelled = false;
		void (async () => {
			// The smallest useful set: CodeMirror's full `basicSetup` and
			// `lang-markdown` (which bundles the HTML, CSS and JS parsers for code
			// fences) cost ~200 KB gz against the bundle ratchet. The bare lezer
			// markdown parser (with GFM) is wrapped in a Language here instead.
			const [
				{ EditorView, keymap, drawSelection, highlightActiveLine },
				{ EditorState, Prec },
				{ defaultKeymap, history, historyKeymap, indentWithTab },
				{ Language, defineLanguageFacet, syntaxHighlighting, defaultHighlightStyle },
				{ parser, GFM },
				{ livePreview },
				linkSuggestions
			] = await Promise.all([
				import('@codemirror/view'),
				import('@codemirror/state'),
				import('@codemirror/commands'),
				import('@codemirror/language'),
				import('@lezer/markdown'),
				// Its own chunk: syntax hidden off the cursor's line, larger headings.
				import('#lib/vault/live-preview.js'),
				links ? import('#lib/vault/wikilink-extension.js') : Promise.resolve(null)
			]);
			if (cancelled) return;
			const theme = EditorView.theme({
				'&': { backgroundColor: 'transparent', color: 'inherit', fontSize: '0.875rem' },
				'.cm-content': {
					fontFamily: 'var(--font-mono, ui-monospace, monospace)',
					caretColor: 'currentColor'
				},
				'.cm-activeLine': {
					backgroundColor: 'color-mix(in oklab, currentColor 6%, transparent)'
				},
				'&.cm-focused': { outline: 'none' },
				'.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
					backgroundColor: 'color-mix(in oklab, var(--primary) 30%, transparent)'
				}
			});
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
						history(),
						drawSelection(),
						highlightActiveLine(),
						keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
						new Language(defineLanguageFacet(), parser.configure([GFM]), [], 'markdown'),
						syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
						livePreview(),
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
			view.focus();
		})();
		return () => {
			cancelled = true;
			view?.destroy();
		};
	});
</script>

{#if loading}
	<p class="text-muted-foreground p-2 text-sm">Loading editor…</p>
{/if}
<div bind:this={host} class="min-h-[24rem]" data-testid="note-editor"></div>
