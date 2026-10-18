import { cardDuration, type RecapCardKind } from './period-recap.js';

/**
 * Story-player state: which card is showing, how far through it is, and
 * whether it is paused. Time only moves through `tick(ms)`, so the component
 * drives it from `requestAnimationFrame` and tests drive it by hand.
 */
export class RecapPlayer {
	readonly cards: RecapCardKind[];
	index = $state(0);
	elapsed = $state(0);
	paused = $state(false);
	finished = $state(false);

	readonly #onCard: (kind: RecapCardKind, index: number) => void;
	readonly #onFinish: () => void;

	constructor(
		cards: RecapCardKind[],
		options: {
			onCard?: (kind: RecapCardKind, index: number) => void;
			onFinish?: () => void;
		} = {}
	) {
		this.cards = cards;
		this.#onCard = options.onCard ?? (() => {});
		this.#onFinish = options.onFinish ?? (() => {});
		if (cards.length > 0) this.#onCard(cards[0], 0);
	}

	get current(): RecapCardKind | undefined {
		return this.cards[this.index];
	}

	get duration(): number {
		return this.current ? cardDuration(this.current) : 0;
	}

	/** 0…1 through the current card. */
	get progress(): number {
		return this.duration === 0 ? 0 : Math.min(1, this.elapsed / this.duration);
	}

	/** 0…1 for segment `i` of the progress bar. */
	segmentProgress(i: number): number {
		if (i < this.index) return 1;
		if (i > this.index) return 0;
		return this.progress;
	}

	tick(ms: number): void {
		if (this.paused || this.finished || this.cards.length === 0) return;
		this.elapsed += ms;
		if (this.elapsed >= this.duration) this.next();
	}

	next(): void {
		if (this.finished) return;
		if (this.index < this.cards.length - 1) {
			this.#show(this.index + 1);
		} else {
			// Stay on the last card; the summary waits for the viewer.
			this.elapsed = this.duration;
			this.finished = true;
			this.#onFinish();
		}
	}

	/** Back one card, or to the start of this one on the first card. */
	previous(): void {
		this.finished = false;
		if (this.index > 0) {
			this.#show(this.index - 1);
		} else {
			this.elapsed = 0;
		}
	}

	restart(): void {
		this.finished = false;
		this.paused = false;
		this.#show(0);
	}

	pause(): void {
		this.paused = true;
	}

	resume(): void {
		this.paused = false;
	}

	togglePause(): void {
		this.paused = !this.paused;
	}

	#show(index: number): void {
		this.index = index;
		this.elapsed = 0;
		this.#onCard(this.cards[index], index);
	}
}
