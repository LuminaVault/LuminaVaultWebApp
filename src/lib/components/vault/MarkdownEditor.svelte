<script lang="ts">
	/**
	 * Backlog E5.2: a CodeMirror 6 markdown editor. Loaded on first use, so the
	 * vault page doesn't pay for it until someone edits. The document is set
	 * once at mount; to replace it (after "load theirs"), re-key the component.
	 */
	import { onMount } from 'svelte';
	import type { EditorView } from '@codemirror/view';

	interface Props {
		value: string;
		label: string;
		onChange: (text: string) => void;
		/** Cmd/Ctrl+S. */
		onSave: () => void;
	}

	let { value, label, onChange, onSave }: Props = $props();

	let host: HTMLDivElement;
	let loading = $state(true);

	onMount(() => {
		let view: EditorView | null = null;
		let cancelled = false;
		void (async () => {
			const [{ EditorView, keymap }, { EditorState, Prec }, { markdown }, { basicSetup }] =
				await Promise.all([
					import('@codemirror/view'),
					import('@codemirror/state'),
					import('@codemirror/lang-markdown'),
					import('codemirror')
				]);
			if (cancelled) return;
			const theme = EditorView.theme({
				'&': { backgroundColor: 'transparent', color: 'inherit', fontSize: '0.875rem' },
				'.cm-content': {
					fontFamily: 'var(--font-mono, ui-monospace, monospace)',
					caretColor: 'currentColor'
				},
				'.cm-gutters': {
					backgroundColor: 'transparent',
					border: 'none',
					color: 'var(--muted-foreground)'
				},
				'.cm-activeLine, .cm-activeLineGutter': {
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
						basicSetup,
						markdown(),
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
