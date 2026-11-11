import { litSet, type GraphIndex } from './graph-model';

/** What the renderer needs to dim and emphasise points. `lit: null` dims nothing. */
export type Highlight = { selected: Set<string>; hover: string | null; lit: Set<string> | null };

/** Which points are selected (in the order picked) and which one is hovered. */
export class GraphSelection {
	selected = $state<string[]>([]);
	hover = $state<string | null>(null);

	click(id: string, additive: boolean): void {
		if (additive) {
			this.selected = this.selected.includes(id)
				? this.selected.filter((s) => s !== id)
				: [...this.selected, id];
			return;
		}
		const onlyThis = this.selected.length === 1 && this.selected[0] === id;
		this.selected = onlyThis ? [] : [id];
	}

	selectGroup(ids: string[], additive: boolean): void {
		const next = additive ? [...this.selected] : [];
		for (const id of ids) if (!next.includes(id)) next.push(id);
		this.selected = next;
	}

	remove(id: string): void {
		if (!this.selected.includes(id)) return;
		this.selected = this.selected.filter((s) => s !== id);
	}

	clear(): void {
		this.selected = [];
	}

	setHover(id: string | null): void {
		this.hover = id;
	}

	/** Drops selected and hovered ids that a filter has hidden. */
	prune(visible: Set<string>): void {
		if (this.selected.some((id) => !visible.has(id))) {
			this.selected = this.selected.filter((id) => visible.has(id));
		}
		if (this.hover !== null && !visible.has(this.hover)) this.hover = null;
	}

	highlight(index: GraphIndex): Highlight {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- Plain snapshot for the renderer, never observed.
		const selected = new Set(this.selected);
		const seeds = this.hover === null ? this.selected : [...this.selected, this.hover];
		return {
			selected,
			hover: this.hover,
			lit: seeds.length === 0 ? null : litSet(index, seeds)
		};
	}
}
