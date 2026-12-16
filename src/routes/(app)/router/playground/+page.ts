// Every playground request is refused while parallel answers are off in
// production. 307, not 308: the page comes back when the flag flips.
import { redirect } from '@sveltejs/kit';
import { SHIPPED } from '#lib/shipped-features.js';

export const load = () => {
	if (!SHIPPED.multiModelAnswers) redirect(307, '/router');
};
