import type { BrainNode } from './brain-api';
import type { VisibleGraph } from './graph-model';
import type { GraphTheme } from './graph-theme';
import type { Highlight } from './selection.svelte';

export type { Highlight } from './selection.svelte';
export type { GraphTheme } from './graph-theme';

export type RendererEvents = {
	onNodeClick(id: string, additive: boolean): void;
	/** Double click / Enter. */
	onNodeOpen(id: string): void;
	onBackgroundClick(): void;
	onHover(id: string | null): void;
};

/** What the 2D canvas and the 3D constellation both offer the page. */
export interface GraphRenderer {
	/** Keeps the positions of ids it already knows. */
	setData(graph: VisibleGraph, colourOf: (n: BrainNode) => string): void;
	setHighlight(h: Highlight): void;
	setTheme(theme: GraphTheme): void;
	/** Explicit user action only (search result, tray "Show"). */
	centreOn(id: string): void;
	/**
	 * The point's current layout position (2D) or view-plane position (3D); x
	 * right, y down. Null if it is not in the graph.
	 */
	positionOf(id: string): { x: number; y: number } | null;
	resize(): void;
	destroy(): void;
}

export type RendererFactory = (
	host: HTMLElement,
	theme: GraphTheme,
	events: RendererEvents
) => GraphRenderer;
