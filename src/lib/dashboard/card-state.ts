export type CardState<T> =
	| { status: 'loading' }
	| { status: 'loaded'; value: T }
	| { status: 'failed'; message: string };

export function cardValue<T>(state: CardState<T>): T | undefined {
	return state.status === 'loaded' ? state.value : undefined;
}

export function isCardLoading<T>(state: CardState<T>): boolean {
	return state.status === 'loading';
}

export function cardErrorMessage<T>(state: CardState<T>): string | null {
	return state.status === 'failed' ? state.message : null;
}

export function loadingState<T>(): CardState<T> {
	return { status: 'loading' };
}

export function loadedState<T>(value: T): CardState<T> {
	return { status: 'loaded', value };
}

export function failedState<T>(message: string): CardState<T> {
	return { status: 'failed', message };
}
