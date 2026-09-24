/**
 * Cross-platform pin for the guided-start contract.
 *
 * `docs/guided-start.md` is the spec, but a doc cannot fail a build. These
 * literals are the doc's table transcribed once more, deliberately duplicated
 * rather than imported, so that editing a string in `guided-start-steps.ts`
 * without editing the contract (and iOS with it) turns red here.
 *
 * The doc itself lives outside this repo, so this test pins the values rather
 * than reading the file: a test that skips when a path is missing pins
 * nothing.
 */

import { describe, expect, it } from 'vitest';
import {
	GUIDED_START_COMPLETION_LINE,
	GUIDED_START_HEADLINE,
	GUIDED_START_NOTHING_PENDING_LINE,
	GUIDED_START_SKIP_LABEL,
	GUIDED_START_STEPS,
	GUIDED_START_TOTAL_STEPS
} from '#lib/onboarding/guided-start-steps.js';

/** docs/guided-start.md § "The three steps", row for row. */
const CONTRACT_STEPS = [
	{
		id: 'save_memory',
		title: 'Save a memory',
		hermieLine: 'Type anything you want to remember, then Save.',
		target: 'composer'
	},
	{
		id: 'sync_learn',
		title: 'Sync & Learn',
		hermieLine: 'Now let me read it — tap Sync & Learn.',
		target: 'sync'
	},
	{
		id: 'ask',
		title: 'Ask about it',
		hermieLine: 'Ask me anything about what you just saved.',
		target: 'chat'
	}
];

describe('guided start parity with docs/guided-start.md', () => {
	it('ships the contract steps in order, ids and copy verbatim', () => {
		expect(GUIDED_START_STEPS.map((step) => ({ ...step }))).toEqual(CONTRACT_STEPS);
	});

	it('keeps the step ids usable as analytics values and data-guide targets', () => {
		// Two separate contracts, deliberately not the same one: a step id is
		// the analytics `step` property, and a target is the `data-guide`
		// attribute value. Steps are tasks and targets are UI locations; they
		// are 1:1 today by coincidence, not by rule. Both are read by humans in
		// PostHog and typed by hand into markup, so anything but lower snake
		// case is a trap.
		for (const step of GUIDED_START_STEPS) {
			expect(step.id).toMatch(/^[a-z][a-z_]*$/);
			expect(step.target).toMatch(/^[a-z][a-z_]*$/);
		}
	});

	it('pins the card copy the contract spells out', () => {
		expect(GUIDED_START_HEADLINE).toBe('Get started with Hermie');
		expect(GUIDED_START_COMPLETION_LINE).toBe(
			"That's the whole loop. Everything you save, I learn."
		);
		expect(GUIDED_START_SKIP_LABEL).toBe('Skip');
		expect(GUIDED_START_NOTHING_PENDING_LINE).toBe(
			"Save something first — then I'll have something to learn."
		);
	});

	it('is exactly three steps, because the progress line reads "n of 3"', () => {
		expect(GUIDED_START_TOTAL_STEPS).toBe(3);
	});
});
