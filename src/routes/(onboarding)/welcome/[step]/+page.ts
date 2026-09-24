import { error } from '@sveltejs/kit';
import { isFunnelStep } from '#lib/onboarding/funnel.js';
import type { PageLoad } from './$types';

/**
 * Reject an unknown step rather than rendering an empty shell. The steps are a
 * closed set, so a URL outside it is a broken link, not a state to recover
 * from.
 */
export const load: PageLoad = ({ params }) => {
	if (!isFunnelStep(params.step)) {
		error(404, 'Unknown onboarding step');
	}
	return { step: params.step };
};
