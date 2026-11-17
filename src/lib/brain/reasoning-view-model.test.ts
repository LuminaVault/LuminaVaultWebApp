import { beforeEach, describe, expect, it, vi } from 'vitest';
import { APIError } from '#lib/api/errors.js';
import type {
	ConnectionExplanation,
	KnowledgeEdge,
	KnowledgeNode,
	ReasoningResult
} from './reasoning-view-model.svelte';

const request = vi.fn();
const requestStream = vi.fn();

vi.mock('#lib/stores/session.svelte.js', () => ({
	session: { api: { request, requestStream } }
}));

const { ReasoningViewModel } = await import('./reasoning-view-model.svelte');

const firstNode: KnowledgeNode = {
	id: '00000000-0000-4000-8000-000000000001',
	kind: 'claim',
	label: 'AI improves recall',
	confidence: 0.92,
	evidence: [{ id: 'ev-n', memoryID: 'mem-node', quote: 'node quote' }]
};
const secondNode: KnowledgeNode = {
	id: '00000000-0000-4000-8000-000000000002',
	kind: 'event',
	label: 'Retrieval experiment',
	confidence: 0.84,
	evidence: []
};
const edge: KnowledgeEdge = {
	id: '00000000-0000-4000-8000-000000000003',
	from: firstNode.id,
	to: secondNode.id,
	predicate: 'supports',
	state: 'asserted',
	confidence: 0.81,
	evidence: [{ id: 'ev-e', memoryID: 'mem-edge', quote: 'edge quote' }]
};
const explanation: ConnectionExplanation = {
	explanation: 'The experiment supports the claim.',
	paths: [{ id: 'path-1', nodes: [firstNode, secondNode], edges: [edge], confidence: 0.81 }],
	confidence: 0.81,
	caveats: []
};
const suggestion: KnowledgeEdge = { ...edge, id: 'suggested-1', state: 'suggested' };
const result: ReasoningResult = {
	answer: '',
	paths: [
		{ id: 'path-1', nodes: [firstNode], edges: [], confidence: 0.8 },
		{ id: 'path-2', nodes: [], edges: [edge], confidence: 0.6 }
	],
	evidence: [{ id: 'ev-r', memoryID: 'mem-result', quote: 'result quote' }],
	confidence: 0.7,
	caveats: [],
	suggestions: [suggestion]
};

const encode = (event: unknown) => new TextEncoder().encode(JSON.stringify(event));

describe('ReasoningViewModel', () => {
	beforeEach(() => {
		request.mockReset();
		requestStream.mockReset();
	});

	it('requests an explanation for two knowledge nodes', async () => {
		request.mockResolvedValue(explanation);
		const vm = new ReasoningViewModel();
		await vm.explainNodes(firstNode.id, secondNode.id);

		expect(request).toHaveBeenCalledWith('/v1/knowledge/connections/explain', {
			method: 'POST',
			body: { fromNodeID: firstNode.id, toNodeID: secondNode.id, maxDepth: 4 },
			signal: expect.any(AbortSignal) as unknown
		});
		expect(vm.explanation).toEqual(explanation);
		expect(vm.loading).toBe(false);
		// The memories behind the explanation's paths light up too.
		expect(vm.highlightedMemoryIDs).toEqual(new Set(['mem-node', 'mem-edge']));
	});

	it('streams an answer and highlights its evidence', async () => {
		requestStream.mockImplementation(
			async (_path: string, options: { onEvent: (d: Uint8Array) => void }) => {
				options.onEvent(encode({ type: 'context', response: structuredClone(result) }));
				options.onEvent(encode({ type: 'token', message: 'Because ' }));
				options.onEvent(encode({ type: 'token', message: 'of recall.' }));
			}
		);
		const vm = new ReasoningViewModel();
		vm.query = '  What connects A, B?  ';
		await vm.reason();

		expect(requestStream).toHaveBeenCalledWith(
			'/v1/knowledge/reason/stream',
			expect.objectContaining({
				method: 'POST',
				body: { query: 'What connects A, B?', maxDepth: 4, limit: 400 }
			})
		);
		expect(vm.result?.answer).toBe('Because of recall.');
		expect(vm.highlightedMemoryIDs).toEqual(new Set(['mem-result', 'mem-node', 'mem-edge']));
	});

	it('narrows highlights to the selected path', () => {
		const vm = new ReasoningViewModel();
		vm.result = structuredClone(result);
		vm.selectPath('path-1');
		expect(vm.highlightedMemoryIDs).toEqual(new Set(['mem-result', 'mem-node']));
		vm.selectPath(null);
		expect(vm.highlightedMemoryIDs.has('mem-edge')).toBe(true);
	});

	it('does not send an empty question', async () => {
		const vm = new ReasoningViewModel();
		vm.query = '   ';
		await vm.reason();
		expect(requestStream).not.toHaveBeenCalled();
	});

	it('reports a stream error event', async () => {
		requestStream.mockImplementation(
			async (_path: string, options: { onEvent: (d: Uint8Array) => void }) => {
				options.onEvent(encode({ type: 'error', message: 'No knowledge yet' }));
			}
		);
		const vm = new ReasoningViewModel();
		vm.query = 'Why?';
		await vm.reason();
		expect(vm.error).toBe('No knowledge yet');
		expect(vm.loading).toBe(false);
	});

	it('removes a reviewed suggestion', async () => {
		request.mockResolvedValue({ ...suggestion, state: 'confirmed' });
		const vm = new ReasoningViewModel();
		vm.result = structuredClone(result);
		await vm.review(suggestion, 'confirm');
		expect(request).toHaveBeenCalledWith(
			`/v1/knowledge/edges/${suggestion.id}/confirm`,
			expect.objectContaining({ method: 'POST', body: {} })
		);
		expect(vm.result?.suggestions).toEqual([]);
	});

	it('abandons an in-flight stream on dispose', async () => {
		let push!: (d: Uint8Array) => void;
		let finish!: () => void;
		let signal!: AbortSignal;
		requestStream.mockImplementation(
			(_path: string, options: { onEvent: (d: Uint8Array) => void; signal: AbortSignal }) => {
				push = options.onEvent;
				signal = options.signal;
				return new Promise<void>((resolve) => {
					finish = resolve;
				});
			}
		);
		const vm = new ReasoningViewModel();
		vm.query = 'Why?';
		const running = vm.reason();
		push(encode({ type: 'context', response: structuredClone(result) }));
		vm.dispose();
		expect(signal.aborted).toBe(true);
		push(encode({ type: 'token', message: 'late' }));
		finish();
		await running;
		expect(vm.result?.answer).toBe('');
	});

	it('keeps the answer and its suggestions when a suggestion is explained', async () => {
		request.mockResolvedValue(explanation);
		const vm = new ReasoningViewModel();
		vm.result = structuredClone(result);
		vm.explanation = { ...explanation, explanation: 'Stale.' };
		const pending = vm.explainNodes(suggestion.from, suggestion.to);
		// The stale explanation goes at once; the answer stays.
		expect(vm.explanation).toBeNull();
		await pending;
		expect(vm.result?.suggestions).toEqual([suggestion]);
		expect(vm.result?.evidence).toEqual(result.evidence);
		expect(vm.explanation).toEqual(explanation);
	});

	it('remembers what an explanation is about until the next question', async () => {
		request.mockResolvedValue(explanation);
		requestStream.mockResolvedValue(undefined);
		const vm = new ReasoningViewModel();
		await vm.explainNodes('a', 'b', 'Hermes and Cloudflare');
		expect(vm.explanationSubject).toBe('Hermes and Cloudflare');
		vm.query = 'Why?';
		await vm.reason();
		expect(vm.explanationSubject).toBeNull();
		expect(vm.explanation).toBeNull();
	});

	it('drops an older explanation when a newer request starts', async () => {
		let first!: (v: ConnectionExplanation) => void;
		request.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					first = resolve;
				})
		);
		const newer = { ...explanation, explanation: 'Newer.' };
		request.mockResolvedValueOnce(newer);
		const vm = new ReasoningViewModel();
		const older = vm.explainNodes('a', 'b');
		await vm.explainNodes('c', 'd');
		first(explanation);
		await older;
		expect(vm.explanation?.explanation).toBe('Newer.');
	});
});

describe('ReasoningViewModel errors and prefill', () => {
	beforeEach(() => {
		request.mockReset();
		requestStream.mockReset();
	});

	it('says what an API failure was, not a generic line', async () => {
		requestStream.mockRejectedValueOnce(APIError.rateLimited(null));
		const vm = new ReasoningViewModel();
		vm.query = 'Why?';
		await vm.reason();
		expect(vm.error).toBe("You've hit today's limit. Try again later.");

		request.mockRejectedValueOnce(APIError.networkFailure(new TypeError('offline')));
		await vm.explainNodes('A', 'B');
		expect(vm.error).toBe('Network unavailable.');
	});

	it('a prefilled question that differs from the answered one clears the answer', async () => {
		requestStream.mockImplementationOnce(
			async (_path: string, options: { onEvent: (data: Uint8Array) => void }) => {
				options.onEvent(encode({ type: 'context', response: { ...result, answer: 'Yes.' } }));
			}
		);
		const vm = new ReasoningViewModel();
		vm.query = 'What connects A, B?';
		await vm.reason();
		expect(vm.result?.answer).toBe('Yes.');

		vm.prefill('What connects A, B?');
		expect(vm.result?.answer).toBe('Yes.');

		vm.explanation = explanation;
		vm.prefill('What connects A, B, C?');
		expect(vm.query).toBe('What connects A, B, C?');
		expect(vm.result).toBeNull();
		expect(vm.explanation).toBeNull();
	});
});
