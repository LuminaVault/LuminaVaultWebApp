import type { GraphIndex } from './graph-model';

export type ArrowKey = 'ArrowRight' | 'ArrowDown' | 'ArrowLeft' | 'ArrowUp';

/** Screen angles: x grows right, y grows down. */
const DIRECTION: Record<ArrowKey, number> = {
	ArrowRight: 0,
	ArrowDown: Math.PI / 2,
	ArrowLeft: Math.PI,
	ArrowUp: -Math.PI / 2
};

export function isArrowKey(key: string): key is ArrowKey {
	return key in DIRECTION;
}

type Position = { x: number; y: number };

/**
 * The neighbour of `id` that lies closest to the arrow's direction. Positions
 * come from `positionOf` (the server's `pos`, or the renderer's layout when it
 * offers one). Without positions for every candidate there is no angle to
 * compare, so the neighbours are taken in label order instead: Right and Down
 * step to the first, Left and Up to the last.
 */
export function neighbourTowards(
	index: GraphIndex,
	id: string,
	key: ArrowKey,
	positionOf: (id: string) => Position | null | undefined
): string | null {
	const near = [...(index.neighbours.get(id) ?? [])].filter((other) => other !== id);
	if (near.length === 0) return null;

	const from = positionOf(id);
	const placed = from ? near.map((other) => ({ id: other, at: positionOf(other) })) : [];
	if (from && placed.every((p) => p.at)) {
		const want = DIRECTION[key];
		let best: { id: string; turn: number; distance: number } | null = null;
		for (const { id: other, at } of placed) {
			const dx = at!.x - from.x;
			const dy = at!.y - from.y;
			const distance = Math.hypot(dx, dy);
			if (distance === 0) continue;
			const turn = Math.abs(normalise(Math.atan2(dy, dx) - want));
			if (
				!best ||
				turn < best.turn - 1e-9 ||
				(Math.abs(turn - best.turn) < 1e-9 && distance < best.distance)
			) {
				best = { id: other, turn, distance };
			}
		}
		if (best) return best.id;
	}

	const label = (other: string) => index.byID.get(other)?.label ?? other;
	near.sort((a, b) => label(a).localeCompare(label(b)) || a.localeCompare(b));
	return key === 'ArrowRight' || key === 'ArrowDown' ? near[0] : near[near.length - 1];
}

/** Into (-π, π]. */
function normalise(angle: number): number {
	let a = angle;
	while (a <= -Math.PI) a += 2 * Math.PI;
	while (a > Math.PI) a -= 2 * Math.PI;
	return a;
}
