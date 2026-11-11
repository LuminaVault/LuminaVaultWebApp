// The third dimension and the seeded randomness of d3-force-3d (3.0.6), which
// the constellation layout uses. Merges with the declarations in d3-force-3d.d.ts.
declare module 'd3-force-3d' {
	export interface SimulationNode {
		z?: number;
		vz?: number;
		fz?: number | null;
	}

	// Merging repeats the original type parameters, used or not.
	// eslint-disable-next-line @typescript-eslint/no-unused-vars
	export interface Simulation<N extends SimulationNode> {
		randomSource(source: () => number): this;
		alphaDecay(decay: number): this;
		alphaMin(min: number): this;
	}

	export function forceZ<N extends SimulationNode>(z?: number): ForcePosition<N>;
}
