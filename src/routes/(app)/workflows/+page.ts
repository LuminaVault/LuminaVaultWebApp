import { redirect } from '@sveltejs/kit';

// This listing was a strict subset of /studio — same `workflowStore`, same
// approvals section, same create-then-open flow. Studio is the surviving
// surface. `workflows/[id]` is the editor and resolves independently of
// whether `workflows/+page` exists, so deep links to a workflow still work.
export const load = () => redirect(308, '/studio');
