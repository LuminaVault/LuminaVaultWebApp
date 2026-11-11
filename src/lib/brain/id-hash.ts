// Stable id hashing shared by the 2D and 3D renderers. No imports: the 2D
// path must not pull the 3D layout in to get it.

/** FNV-1a over the id's UTF-16 code units: a stable unsigned 32-bit hash. */
export function hashID(id: string, seed = 0x811c9dc5): number {
	let h = seed >>> 0;
	for (let i = 0; i < id.length; i++) {
		h ^= id.charCodeAt(i);
		h = Math.imul(h, 0x01000193) >>> 0;
	}
	return h;
}

/**
 * Murmur3's finaliser: spreads every input bit over the output, so ids or
 * indices that differ in one character give unrelated values.
 */
export function mix32(h: number): number {
	h ^= h >>> 16;
	h = Math.imul(h, 0x85ebca6b);
	h ^= h >>> 13;
	h = Math.imul(h, 0xc2b2ae35);
	h ^= h >>> 16;
	return h >>> 0;
}
