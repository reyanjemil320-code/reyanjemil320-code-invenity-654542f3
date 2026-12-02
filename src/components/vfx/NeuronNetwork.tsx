import { useEffect, useState } from "react";

/**
 * NeuronNetwork — composites.archi-style living constellation.
 * Golden synapses (#F5C542) fire light pulses that travel from node to node
 * along organic curved paths, while neuron nodes ripple softly.
 * Pure SVG + SMIL (no JS animation loop) → cheap, smooth, theme-agnostic.
 */

const GOLD = "#F5C542";
const BEND = 0.08; // how far each synapse bows away from a straight line

// Hand-placed neurons across a 600×600 field. Node 0 = centre (where the bulb lives).
const NODES: ReadonlyArray<{ x: number; y: number }> = [
  { x: 300, y: 300 }, // 0 — centre
  { x: 128, y: 116 }, // 1
  { x: 302, y: 58 }, // 2
  { x: 468, y: 100 }, // 3
  { x: 548, y: 264 }, // 4
  { x: 498, y: 446 }, // 5
  { x: 326, y: 544 }, // 6
  { x: 138, y: 488 }, // 7
  { x: 52, y: 302 }, // 8
  { x: 212, y: 206 }, // 9
  { x: 396, y: 200 }, // 10
  { x: 430, y: 344 }, // 11
  { x: 298, y: 416 }, // 12
  { x: 172, y: 348 }, // 13
  { x: 64, y: 146 }, // 14
  { x: 548, y: 132 }, // 15
];

// Synapse wiring: pairs of node indices.
const EDGES: ReadonlyArray<readonly [number, number]> = [
  [0, 9], [0, 10], [0, 11], [0, 12], [0, 13],
  [9, 10], [10, 11], [11, 12], [12, 13], [9, 13],
  [9, 1], [1, 14], [14, 8], [8, 13], [1, 2],
  [10, 2], [2, 15], [15, 3], [3, 4], [4, 11],
  [4, 5], [5, 6], [6, 12], [6, 7], [7, 8],
];

const lengthOf = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(b.x - a.x, b.y - a.y);

/** Quadratic path between two nodes, bowed perpendicular by `bend × len`. */
function synapsePath(
  a: { x: number; y: number },
  b: { x: number; y: number },
  bend: number,
): string {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const cx = mx + (-dy / len) * bend * len;
  const cy = my + (dx / len) * bend * len;
  return `M ${a.x} ${a.y} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x} ${b.y}`;
}

/**
 * Renders the neural field. All animation is SMIL — the browser composites it
 * off the main thread, and we skip it entirely for prefers-reduced-motion.
 *
 * `fit` mirrors SVG preserveAspectRatio: "meet" fits the whole constellation
 * inside the box (hero), "slice" covers the box and bleeds off the edges
 * (section backgrounds).
 */
export function NeuronNetwork({
  className = "",
  fit = "meet",
}: {
  className?: string;
  fit?: "meet" | "slice";
}) {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return (
    <svg
      viewBox="0 0 600 600"
      preserveAspectRatio={fit === "slice" ? "xMidYMid slice" : "xMidYMid meet"}
      className={className}
      aria-hidden="true"
    >
      <defs>
        <filter id="nn-glow" x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="2.6" />
        </filter>
      </defs>

      {/* resting synapses */}
      {EDGES.map(([a, b], i) => (
        <path
          key={`edge-${i}`}
          d={synapsePath(NODES[a], NODES[b], i % 2 ? BEND : -BEND)}
          fill="none"
          stroke={GOLD}
          strokeOpacity={0.14}
          strokeWidth={1}
        />
      ))}

      {/* occasional synapse flash — a whole link lights up as a pulse passes */}
      {!reduced &&
        EDGES.map(([a, b], i) =>
          i % 3 === 0 ? (
            <path
              key={`flash-${i}`}
              d={synapsePath(NODES[a], NODES[b], i % 2 ? BEND : -BEND)}
              fill="none"
              stroke={GOLD}
              strokeWidth={1.2}
              opacity={0}
            >
              <animate
                attributeName="opacity"
                values="0;0.55;0"
                dur={`${3.6 + (i % 5) * 0.7}s`}
                begin={`-${(i * 1.1).toFixed(2)}s`}
                repeatCount="indefinite"
              />
            </path>
          ) : null,
        )}

      {/* hidden motion guides — reversed copies let pulses flow both ways */}
      {EDGES.map(([a, b], i) => {
        const bend = i % 2 ? BEND : -BEND;
        const d =
          i % 2 === 0
            ? synapsePath(NODES[a], NODES[b], bend)
            : synapsePath(NODES[b], NODES[a], -bend);
        return <path key={`guide-${i}`} id={`nn-guide-${i}`} d={d} fill="none" stroke="none" />;
      })}

      {/* travelling golden pulses — a soft halo plus a bright core */}
      {!reduced &&
        EDGES.map(([a, b], i) => {
          const len = lengthOf(NODES[a], NODES[b]);
          const dur = (1.6 + (len / 600) * 1.6).toFixed(2); // 1.7–3.2s by link length
          const off = ((i * 0.73) % 2.4).toFixed(2);
          return (
            <g key={`pulse-${i}`}>
              <circle r={7.5} fill={GOLD} opacity={0} filter="url(#nn-glow)">
                <animateMotion dur={`${dur}s`} begin={`-${off}s`} repeatCount="indefinite">
                  <mpath href={`#nn-guide-${i}`} xlinkHref={`#nn-guide-${i}`} />
                </animateMotion>
                <animate
                  attributeName="opacity"
                  values="0;0.45;0.45;0"
                  keyTimes="0;0.12;0.82;1"
                  dur={`${dur}s`}
                  begin={`-${off}s`}
                  repeatCount="indefinite"
                />
              </circle>
              <circle r={2.4} fill={GOLD} opacity={0}>
                <animateMotion dur={`${dur}s`} begin={`-${off}s`} repeatCount="indefinite">
                  <mpath href={`#nn-guide-${i}`} xlinkHref={`#nn-guide-${i}`} />
                </animateMotion>
                <animate
                  attributeName="opacity"
                  values="0;1;1;0"
                  keyTimes="0;0.12;0.82;1"
                  dur={`${dur}s`}
                  begin={`-${off}s`}
                  repeatCount="indefinite"
                />
              </circle>
            </g>
          );
        })}

      {/* neuron nodes — gold dots with gentle rippling rings */}
      {NODES.map((n, i) => (
        <g key={`node-${i}`}>
          <circle
            cx={n.x}
            cy={n.y}
            r={i === 0 ? 4.5 : 3}
            fill={GOLD}
            opacity={0.5}
            filter="url(#nn-glow)"
          />
          <circle cx={n.x} cy={n.y} r={i === 0 ? 2.2 : 1.6} fill={GOLD} opacity={0.9} />
          {!reduced && (
            <circle cx={n.x} cy={n.y} r={3} fill="none" stroke={GOLD} strokeWidth={0.8}>
              <animate
                attributeName="r"
                values="3;9;3"
                dur={`${3.2 + (i % 4) * 0.9}s`}
                begin={`-${(i * 0.61).toFixed(2)}s`}
                repeatCount="indefinite"
              />
              <animate
                attributeName="opacity"
                values="0.4;0;0.4"
                dur={`${3.2 + (i % 4) * 0.9}s`}
                begin={`-${(i * 0.61).toFixed(2)}s`}
                repeatCount="indefinite"
              />
            </circle>
          )}
        </g>
      ))}
    </svg>
  );
}

export default NeuronNetwork;
