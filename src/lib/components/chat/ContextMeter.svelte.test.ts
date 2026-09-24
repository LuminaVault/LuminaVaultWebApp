import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import ContextMeter from './ContextMeter.svelte';
import type { RouterRoutingEventDTO, RouterUsageDTO } from '#lib/chat/types.js';

function routing(over: Partial<RouterRoutingEventDTO> = {}): RouterRoutingEventDTO {
	return {
		executionID: 'e',
		phase: 'selected',
		profileID: 'p',
		profileName: 'Auto',
		taskType: 'general',
		strategy: 'sequential',
		activeRoutes: [],
		...over
	} as RouterRoutingEventDTO;
}

describe('ContextMeter', () => {
	it('shows a gauge when both numbers are present', async () => {
		const screen = render(ContextMeter, {
			routing: routing({ promptTokens: 50_000, contextWindowTokens: 100_000 }),
			usage: null
		});
		await expect.element(screen.getByText('50%')).toBeInTheDocument();
	});

	/// The rule the whole feature hangs on: a gauge that is wrong is worse
	/// than no gauge, because the user cannot tell the two apart.
	it('shows nothing without a prompt size', async () => {
		const screen = render(ContextMeter, {
			routing: routing({ contextWindowTokens: 100_000 }),
			usage: null
		});
		expect(screen.container.querySelector('[role="status"]')).toBeNull();
	});

	it('shows nothing without a context window', async () => {
		// This is the managed-tenant case: the window is scrubbed because it
		// fingerprints the model, so managed users get a receipt, not a gauge.
		const screen = render(ContextMeter, {
			routing: routing({ promptTokens: 50_000 }),
			usage: null
		});
		expect(screen.container.querySelector('[role="status"]')).toBeNull();
	});

	it('falls back to the window on the usage receipt', async () => {
		const usage = {
			executionID: 'e',
			tokensIn: 1,
			tokensOut: 1,
			estimatedCostUsdMicros: 1,
			latencyMs: 1,
			usageEstimated: false,
			contextWindowTokens: 200_000
		} as RouterUsageDTO;
		const screen = render(ContextMeter, {
			routing: routing({ promptTokens: 20_000 }),
			usage
		});
		await expect.element(screen.getByText('10%')).toBeInTheDocument();
	});

	it('clamps a prompt larger than the window instead of overflowing', async () => {
		const screen = render(ContextMeter, {
			routing: routing({ promptTokens: 250_000, contextWindowTokens: 100_000 }),
			usage: null
		});
		await expect.element(screen.getByText('100%')).toBeInTheDocument();
	});

	/// Trimming is otherwise invisible, and a user whose assistant forgot
	/// something deserves to know why.
	it('says when earlier turns were dropped', async () => {
		const screen = render(ContextMeter, {
			routing: routing({
				promptTokens: 90_000,
				contextWindowTokens: 100_000,
				droppedHistoryTurns: 3
			}),
			usage: null
		});
		await expect.element(screen.getByText('3 earlier turns dropped to fit')).toBeInTheDocument();
	});

	it('uses the singular for one dropped turn', async () => {
		const screen = render(ContextMeter, {
			routing: routing({ droppedHistoryTurns: 1 }),
			usage: null
		});
		await expect.element(screen.getByText('1 earlier turn dropped to fit')).toBeInTheDocument();
	});
});
