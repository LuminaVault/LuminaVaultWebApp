import { describe, expect, it } from 'vitest';
import { ChatViewModel } from './chat-view-model.svelte';

/** The view model's SSE handler is private; the tests drive it the way the
 *  transport does, one encoded frame at a time. */
function feed(vm: ChatViewModel, frame: unknown): void {
	const handle = (vm as unknown as { handleStreamEvent(data: Uint8Array): void }).handleStreamEvent;
	handle.call(vm, new TextEncoder().encode(JSON.stringify(frame)));
}

describe('ChatViewModel stream errors', () => {
	it('offers the recovery actions a mid-stream refusal carries', () => {
		const vm = new ChatViewModel();

		feed(vm, {
			type: 'error',
			payload: 'Free messages are unavailable right now.',
			code: 'free_lane_unavailable',
			cta: ['add_key', 'switch_to_managed']
		});

		expect(vm.phase).toEqual({ failed: 'Free messages are unavailable right now.' });
		expect(vm.recoveryActions).toEqual(['add_key', 'switch_to_managed']);
	});

	it('offers nothing for a plain stream error', () => {
		const vm = new ChatViewModel();
		vm.recoveryActions = ['add_key'];

		feed(vm, { type: 'error', payload: 'upstream failure' });

		expect(vm.phase).toEqual({ failed: 'upstream failure' });
		expect(vm.recoveryActions).toEqual([]);
	});
});
