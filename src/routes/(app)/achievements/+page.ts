import { redirect } from '@sveltejs/kit';

// Achievements is a tab of Today now. 308 rather than 302 so bookmarks and
// any link already out in the world resolve permanently.
export const load = () => redirect(308, '/today/achievements');
