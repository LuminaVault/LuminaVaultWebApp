// Minimal types for the parts of d3-force-3d (3.0.6, untyped) that render-2d.ts calls.
declare module 'd3-force-3d' {
	export interface SimulationNode {
		index?: number;
		x?: number;
		y?: number;
		vx?: number;
		vy?: number;
		fx?: number | null;
		fy?: number | null;
	}

	export interface SimulationLink<N extends SimulationNode> {
		source: N | string;
		target: N | string;
	}

	export interface Force<N extends SimulationNode> {
		(alpha: number): void;
		initialize?(nodes: N[], ...rest: unknown[]): void;
	}

	export interface Simulation<N extends SimulationNode> {
		tick(iterations?: number): this;
		stop(): this;
		numDimensions(n: 1 | 2 | 3): this;
		nodes(nodes: N[]): this;
		nodes(): N[];
		alpha(a: number): this;
		alpha(): number;
		alphaTarget(a: number): this;
		alphaTarget(): number;
		force(name: string, force: Force<N> | null): this;
	}

	export interface ForceLink<
		N extends SimulationNode,
		L extends SimulationLink<N>
	> extends Force<N> {
		links(links: L[]): this;
		id(id: (node: N) => string): this;
		distance(distance: number | ((link: L) => number)): this;
	}

	export interface ForceManyBody<N extends SimulationNode> extends Force<N> {
		strength(strength: number): this;
		distanceMax(distance: number): this;
	}

	export interface ForceCollide<N extends SimulationNode> extends Force<N> {
		radius(radius: number | ((node: N) => number)): this;
	}

	export interface ForcePosition<N extends SimulationNode> extends Force<N> {
		strength(strength: number): this;
	}

	export function forceSimulation<N extends SimulationNode>(
		nodes?: N[],
		numDimensions?: 1 | 2 | 3
	): Simulation<N>;
	export function forceLink<N extends SimulationNode, L extends SimulationLink<N>>(
		links?: L[]
	): ForceLink<N, L>;
	export function forceManyBody<N extends SimulationNode>(): ForceManyBody<N>;
	export function forceCollide<N extends SimulationNode>(
		radius?: number | ((node: N) => number)
	): ForceCollide<N>;
	export function forceX<N extends SimulationNode>(x?: number): ForcePosition<N>;
	export function forceY<N extends SimulationNode>(y?: number): ForcePosition<N>;
}
