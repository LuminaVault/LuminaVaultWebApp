// GLSL for the 3D constellation. three.js turns `attribute`, `varying` and
// `gl_FragColor` into GLSL 3 for WebGL 2 and injects `position` and the
// matrices. Colours arrive as sRGB and are written out unchanged.

/**
 * Stars and hubs: one soft sprite per point. Size is world size over view
 * depth, clamped so a far star keeps a visible minimum; `starPixelSize` in
 * `render-3d-helpers.ts` is the same formula for picking.
 */
export const STAR_VERTEX = /* glsl */ `
attribute vec3 aColour;
attribute float aSize;
attribute float aBright;
attribute float aDim;
attribute float aHub;
uniform float uPxPerUnit;
uniform float uMinPx;
uniform float uMaxPx;
uniform float uHubMaxPx;
varying vec3 vColour;
varying float vIntensity;
varying float vHub;
varying float vPx;
void main() {
	vec4 mv = modelViewMatrix * vec4(position, 1.0);
	float depth = -mv.z;
	float top = aHub > 0.5 ? uHubMaxPx : uMaxPx;
	float px = depth > 0.0 ? aSize * uPxPerUnit / depth : top;
	px = clamp(px, uMinPx, top);
	gl_PointSize = px;
	gl_Position = projectionMatrix * mv;
	vColour = aColour;
	vIntensity = aBright * aDim;
	vHub = aHub;
	vPx = px;
}
`;

/**
 * Items, dark: a bright core pulled toward white inside a gentle halo that
 * falls to nothing at the sprite's edge, cut where the halo has faded so no
 * fragment is spent on an invisible fringe; a small sprite gets a wider core
 * so a distant star is still a point. Output is premultiplied for screen
 * blending. Items, light: a crisp, slightly deepened ink dot. Hubs: a
 * thin, quiet ring with a faint centre, in the hub colour, never larger than
 * `uHubMaxPx` so tags and authors stay small marks beside the notes.
 */
export const STAR_FRAGMENT = /* glsl */ `
uniform float uLight;
uniform vec3 uHub;
varying vec3 vColour;
varying float vIntensity;
varying float vHub;
varying float vPx;
void main() {
	vec2 c = gl_PointCoord * 2.0 - 1.0;
	float d2 = dot(c, c);
	if (d2 > 1.0) discard;
	float d = sqrt(d2);
	vec3 colour;
	float a;
	if (vHub > 0.5) {
		float px = 2.0 / vPx;
		float ring = 1.0 - smoothstep(0.4 * px, 1.4 * px, abs(d - 0.7));
		float centre = exp(-d2 * 40.0) * 0.4;
		a = max(ring * 0.5, centre) * vIntensity;
		colour = uHub;
	} else {
		float edge = 1.0 - smoothstep(0.75, 1.0, d);
		if (uLight < 0.5) {
			// Night: a gaussian core inside a soft halo, written premultiplied
			// for screen blending, so a dense cluster brightens without burning.
			float sharp = mix(3.2, 16.6, smoothstep(4.0, 22.0, vPx));
			float core = exp(-d2 * sharp);
			float halo = exp(-d2 * 3.2) * 0.22;
			a = min(1.0, core * 0.88 + halo) * edge * vIntensity;
			colour = mix(vColour, vec3(1.0), core * 0.5);
		} else {
			// A pale page has no glow to read: an ink dot with an antialiased
			// rim and the faintest wash around it.
			float aa = 2.4 / vPx;
			float r0 = max(0.15, 1.8 / vPx);
			float ink = 1.0 - smoothstep(r0 - aa * 0.5, r0 + aa * 0.5, d);
			float wash = exp(-d2 * 12.0) * 0.05;
			a = min(1.0, ink * 0.9 + wash) * edge * vIntensity;
			colour = vColour * (1.0 - ink * 0.25);
		}
	}
	if (a < 0.004) discard;
	gl_FragColor = uLight < 0.5 ? vec4(colour * a, a) : vec4(colour, a);
}
`;

/** Constellation lines: per-vertex sRGB colour and alpha. */
export const LINE_VERTEX = /* glsl */ `
attribute vec4 aColour;
varying vec4 vColour;
void main() {
	vColour = aColour;
	gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const LINE_FRAGMENT = /* glsl */ `
varying vec4 vColour;
void main() {
	gl_FragColor = vColour;
}
`;

/** Selected stars: a thin ring of constant on-screen size. */
export const RING_VERTEX = /* glsl */ `
uniform float uPx;
void main() {
	gl_PointSize = uPx;
	gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const RING_FRAGMENT = /* glsl */ `
uniform vec3 uColour;
uniform float uPx;
void main() {
	vec2 c = gl_PointCoord * 2.0 - 1.0;
	float d = length(c);
	float px = 2.0 / uPx;
	float ring = 1.0 - smoothstep(0.6 * px, 1.5 * px, abs(d - (1.0 - 2.5 * px)));
	if (ring < 0.01) discard;
	gl_FragColor = vec4(uColour, ring * 0.95);
}
`;

/** The far sky: fixed-size faint points, built once. */
export const BACKDROP_VERTEX = /* glsl */ `
attribute float aSize;
attribute float aBright;
uniform float uPixelRatio;
varying float vBright;
void main() {
	gl_PointSize = aSize * uPixelRatio;
	gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
	vBright = aBright;
}
`;

export const BACKDROP_FRAGMENT = /* glsl */ `
uniform vec3 uColour;
uniform float uAlpha;
varying float vBright;
void main() {
	vec2 c = gl_PointCoord * 2.0 - 1.0;
	float d2 = dot(c, c);
	if (d2 > 1.0) discard;
	gl_FragColor = vec4(uColour, exp(-d2 * 4.0) * vBright * uAlpha);
}
`;
