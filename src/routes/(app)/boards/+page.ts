import { redirect } from '@sveltejs/kit';

// Boards is a tab of Teams now. 308 rather than 302 so bookmarks and any link
// already out in the world resolve permanently.
export const load = () => redirect(308, '/teams/boards');
