import { redirect } from '@sveltejs/kit';
import { FUNNEL_STEPS } from '#lib/onboarding/funnel.js';

/** `/welcome` is the funnel's front door; the steps themselves own the URLs. */
export function load() {
	redirect(307, `/welcome/${FUNNEL_STEPS[0]}`);
}
