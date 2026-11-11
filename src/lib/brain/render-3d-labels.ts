// The constellation's label overlay: up to 24 HTML labels over the canvas,
// chosen and placed when the camera stops, carried along while it glides.
import type { GraphTheme } from './graph-theme';
import { LabelBoxes, labelSpotsInto, SMALL_GRAPH, type LabelSpot } from './render-2d-helpers';
import {
	labelQuota,
	placeClear,
	rankLabels,
	spotsInView,
	TIER_SELECTED
} from './render-3d-helpers';

export const MAX_LABELS = 24;
const LABEL_PX = 11;
const PAD_X = 5;
const PLATE_PERCENT = 78;

/** What a layout needs from the renderer's projected view. */
export type LabelView = {
	/** x, y and view depth per point, in CSS px. */
	screen: Float32Array;
	/** Pick radius per point, in CSS px. */
	radii: Float32Array;
	tiers: Uint8Array;
	weights: Float32Array;
	texts: readonly string[];
	count: number;
	width: number;
	height: number;
};

export class StarLabels {
	private readonly overlay: HTMLDivElement;
	private readonly els: HTMLSpanElement[] = [];
	private readonly boxes = new LabelBoxes();
	private readonly spots: LabelSpot[] = [];
	private readonly fitting: LabelSpot[] = [];
	private readonly chosen: LabelSpot = { x0: 0, y0: 0, x1: 0, y1: 0, tx: 0, ty: 0 };
	private readonly ranked: number[] = [];
	/** Per shown label: its point and its offset from it, for following a glide. */
	private readonly point = new Int32Array(MAX_LABELS);
	private readonly dx = new Float32Array(MAX_LABELS);
	private readonly dy = new Float32Array(MAX_LABELS);
	private readonly widths = new Map<string, number>();
	private readonly measure: CanvasRenderingContext2D | null;
	private readonly clear: number;
	private readonly ringPx: number;
	private font = '';
	private shown = 0;

	/**
	 * @param clear Share of a point's pick radius a label keeps clear of.
	 * @param ringPx Diameter of the selection ring, which a selected label clears.
	 */
	constructor(host: HTMLElement, theme: GraphTheme, clear: number, ringPx: number) {
		this.clear = clear;
		this.ringPx = ringPx;
		this.overlay = document.createElement('div');
		this.overlay.setAttribute('aria-hidden', 'true');
		this.overlay.style.cssText =
			'position:absolute;inset:0;overflow:hidden;pointer-events:none;contain:strict;';
		for (let i = 0; i < MAX_LABELS; i++) {
			const el = document.createElement('span');
			el.style.cssText = `position:absolute;left:0;top:0;display:none;white-space:nowrap;font-size:${LABEL_PX}px;line-height:${LABEL_PX + 3}px;padding:0 ${PAD_X}px;border-radius:3px;will-change:transform;`;
			this.overlay.appendChild(el);
			this.els.push(el);
		}
		this.measure = document.createElement('canvas').getContext('2d');
		this.setTheme(theme);
		host.appendChild(this.overlay);
	}

	setTheme(theme: GraphTheme): void {
		if (theme.font !== this.font) {
			this.font = theme.font;
			this.widths.clear();
		}
		this.overlay.style.fontFamily = theme.font;
		const plate = `color-mix(in srgb, ${theme.background} ${PLATE_PERCENT}%, transparent)`;
		for (const el of this.els) {
			el.style.color = theme.label;
			el.style.background = plate;
		}
	}

	get visible(): number {
		return this.shown;
	}

	hide(): void {
		for (let i = 0; i < this.shown; i++) this.els[i].style.display = 'none';
		this.shown = 0;
	}

	/**
	 * Chooses and places up to 24 labels (fewer in a small view): selected
	 * first, then lit, then the heaviest. Labels stay wholly inside the view.
	 */
	layout(v: LabelView): void {
		this.hide();
		if (v.count === 0 || v.width === 0 || v.height === 0) return;
		rankLabels(v.screen, v.tiers, v.weights, v.count, v.width, v.height, this.ranked);
		this.boxes.clear();
		// Selection rings claim their space first, so no label covers one; in a
		// small graph every star does, as the 2D view keeps labels off points.
		const ring = this.ringPx / 2 + 1;
		const everyStar = v.count <= SMALL_GRAPH;
		for (let r = 0; r < this.ranked.length; r++) {
			const i = this.ranked[r];
			const selected = v.tiers[i] === TIER_SELECTED;
			if (!selected && !everyStar) break;
			const cx = v.screen[i * 3];
			const cy = v.screen[i * 3 + 1];
			const half = selected ? ring : v.radii[i] * this.clear + 1;
			this.boxes.occupy(cx - half, cy - half, cx + half, cy + half);
		}
		let placed = 0;
		const quota = labelQuota(v.width, v.height, MAX_LABELS);
		for (let r = 0; r < this.ranked.length && placed < quota; r++) {
			const i = this.ranked[r];
			const cx = v.screen[i * 3];
			const cy = v.screen[i * 3 + 1];
			const seed = v.tiers[i] === TIER_SELECTED;
			const reach = Math.max(v.radii[i] * this.clear, seed ? this.ringPx / 2 : 0) + 2;
			const text = v.texts[i];
			// The label box is the plate: text plus padding either side.
			labelSpotsInto(this.spots, cx, cy, reach, this.textWidth(text) + PAD_X * 2 - 4, LABEL_PX);
			// Overlaps are resolved by rank: a lower-ranked label that would
			// collide is dropped; a selected one moves down until clear.
			const fit = spotsInView(this.spots, v.width, v.height, seed, this.fitting);
			const at = placeClear(this.boxes, fit, seed, this.chosen);
			if (!at) continue;
			const el = this.els[placed];
			el.textContent = text;
			el.style.fontWeight = seed ? '600' : '';
			el.style.transform = `translate(${Math.round(at.x0)}px,${Math.round(at.y0)}px)`;
			el.style.display = '';
			this.point[placed] = i;
			this.dx[placed] = at.x0 - cx;
			this.dy[placed] = at.y0 - cy;
			placed++;
		}
		this.shown = placed;
	}

	/** The same labels, moved with their points (the glide after a drag, the idle turn). */
	follow(screen: Float32Array): void {
		for (let l = 0; l < this.shown; l++) {
			const i = this.point[l];
			const x = screen[i * 3];
			const y = screen[i * 3 + 1];
			const el = this.els[l];
			if (!Number.isFinite(x)) {
				el.style.display = 'none';
				continue;
			}
			el.style.display = '';
			el.style.transform = `translate(${Math.round(x + this.dx[l])}px,${Math.round(y + this.dy[l])}px)`;
		}
	}

	destroy(): void {
		this.overlay.remove();
		this.widths.clear();
	}

	private textWidth(text: string): number {
		let w = this.widths.get(text);
		if (w === undefined) {
			if (this.measure) this.measure.font = `${LABEL_PX}px ${this.font}`;
			w = this.measure ? this.measure.measureText(text).width : text.length * 6;
			this.widths.set(text, w);
		}
		return w;
	}
}
