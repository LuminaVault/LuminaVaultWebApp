/**
 * Wraps an async `load` so it runs at most once per successful result: the
 * first call starts it, concurrent calls share that same in-flight promise,
 * and later calls return the cached value without calling `load` again.
 *
 * A rejection is not cached. If `load` throws, the failure is cleared before
 * it is rethrown, so the next call starts a fresh attempt instead of
 * replaying the same dead promise forever — a single flaky load (a dropped
 * network request, a bad deploy) would otherwise disable whatever depends on
 * it for the life of the caller that created this loader.
 */
export function createLazyLoader<T>(load: () => Promise<T>): () => Promise<T> {
	let value: T | undefined;
	let hasValue = false;
	let pending: Promise<T> | null = null;

	return function loadOnce(): Promise<T> {
		if (hasValue) return Promise.resolve(value as T);
		if (!pending) {
			pending = load().then(
				(result) => {
					value = result;
					hasValue = true;
					pending = null;
					return result;
				},
				(error) => {
					pending = null;
					throw error;
				}
			);
		}
		return pending;
	};
}
