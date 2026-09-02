// Public legal page: prerendered to static HTML at build time so it is
// reachable and indexable without the worker, which is what App Store
// Connect, crawlers and a stranger with JavaScript off all need.
export const prerender = true;
export const ssr = true;
