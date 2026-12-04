import { BULB_EDGES, BULB_NODES, BULB_IMG_H, BULB_IMG_W } from "./bulb-graph";

/**
 * INVENITY bulb artwork - the golden neural-network lightbulb emblem.
 *
 * History note: this file used to carry the artwork as a ~24 KB base64
 * data URI, and twice a push silently dropped a couple of characters
 * mid-stream, corrupting the PNG so the emblem silently fell back to the
 * canvas mesh. Lesson learned - the artwork is now GENERATED here at
 * runtime as a crisp vector SVG data URI, traced from the exact same
 * bulb-graph mesh that the canvas animation and the logo fallback use.
 * Nothing to corrupt, no broken path, same golden look at every size.
 *
 * Geometry matches bulb-graph.ts: the mesh occupies its box inside the
 * 380x512 frame, so the canvas signal layer aligns with the art.
 */
const W = BULB_IMG_W;
const H = BULB_IMG_H;

const px = (v: number) => Math.round(v * 100) / 100;

const filaments = BULB_EDGES.map(([a, b]) => {
  const [ax, ay] = BULB_NODES[a];
  const [bx, by] = BULB_NODES[b];
  return `<line x1="${px(ax * W)}" y1="${px(ay * H)}" x2="${px(bx * W)}" y2="${px(by * H)}"/>`;
}).join("");

const glowDots = BULB_NODES.map(([x, y]) => `<circle cx="${px(x * W)}" cy="${px(y * H)}" r="7"/>`).join("");
const coreDots = BULB_NODES.map(([x, y]) => `<circle cx="${px(x * W)}" cy="${px(y * H)}" r="2.8"/>`).join("");

const svg =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">` +
  `<defs>` +
  `<filter id="bulbGlow" x="-60%" y="-60%" width="220%" height="220%">` +
  `<feGaussianBlur stdDeviation="6"/></filter>` +
  `<radialGradient id="bulbAmbient" cx="50%" cy="42%" r="55%">` +
  `<stop offset="0%" stop-color="#F5C242" stop-opacity="0.28"/>` +
  `<stop offset="55%" stop-color="#F5C242" stop-opacity="0.10"/>` +
  `<stop offset="100%" stop-color="#F5C242" stop-opacity="0"/></radialGradient>` +
  `</defs>` +
  `<rect width="${W}" height="${H}" fill="url(#bulbAmbient)"/>` +
  `<g stroke="#F5C242" stroke-width="2.4" stroke-linecap="round" opacity="0.9" fill="none">${filaments}</g>` +
  `<g fill="#F5C242" filter="url(#bulbGlow)" opacity="0.85">${glowDots}</g>` +
  `<g fill="#FFE9B0">${coreDots}</g>` +
  `</svg>`;

export const BULB_ART = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
