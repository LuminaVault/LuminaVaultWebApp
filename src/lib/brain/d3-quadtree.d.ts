// Minimal types for the parts of d3-quadtree (3.0.1, untyped here) that render-2d calls.
declare module 'd3-quadtree' {
	export interface QuadtreeLeaf<T> {
		data: T;
		next?: QuadtreeLeaf<T>;
		length?: undefined;
	}

	export type QuadtreeInternalNode<T> = Array<
		QuadtreeInternalNode<T> | QuadtreeLeaf<T> | undefined
	>;

	export interface Quadtree<T> {
		size(): number;
		visit(
			callback: (
				node: QuadtreeInternalNode<T> | QuadtreeLeaf<T>,
				x0: number,
				y0: number,
				x1: number,
				y1: number
			) => boolean | void
		): this;
	}

	export function quadtree<T>(
		data: T[],
		x: (datum: T) => number,
		y: (datum: T) => number
	): Quadtree<T>;
}
