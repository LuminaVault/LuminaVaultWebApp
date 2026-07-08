// HER-235 3D viz — WebGL/Three.js is browser-only; disable SSR for this route
// so the Cloudflare Workers server bundle never tries to render it.
export const ssr = false;
