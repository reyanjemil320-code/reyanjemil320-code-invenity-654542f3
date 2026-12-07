import { forwardRef } from "react";
import { Logo } from "./Logo";
import { BULB_NODES, BULB_EDGES, BULB_IMG_W, BULB_IMG_H } from "@/assets/bulb-graph";
import { useTheme } from "@/components/theme-provider";

interface LogoProps {
  showText?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
}

/**
 * The constellation bulb emblem - a drop-in wrapper around <Logo />.
 *
 * Logo.tsx itself is UNTOUCHED (owner's hard rule): it still renders inside
 * this wrapper exactly as shipped, supplying the click-to-home behaviour
 * and the INVENITY wordmark. Only its bulb artwork is visually replaced:
 * the wrapper hides the rendered <img> with scoped CSS and overlays a
 * hand-built constellation bulb drawn from bulb-graph v3 - the mesh traced
 * PIXEL-EXACT from the owner's reference artwork (glowing node sphere +
 * zigzag screw threads), so the mark reads as the reference, not a sketch.
 *
 * Layers of the illusion:
 *  - a glow halo breathing behind the bulb;
 *  - the filament web drawing itself in once on mount (staggered, like a
 *    constellation being inked);
 *  - every node twinkling on its own slow rhythm;
 *  - light SPARKS running along a few filaments forever - the creative
 *    signature animation (no orbit ring, ever);
 *  - the whole bulb bobbing gently, speeding up when hovered.
 * prefers-reduced-motion gets a complete, still bulb.
 */
export const LogoConstellation = forwardRef<HTMLButtonElement, LogoProps>(
  ({ showText = true, size = "md" }, _ref) => {
    const { resolvedTheme } = useTheme();
    const isDark = resolvedTheme === "dark";

    // match the artwork box the wrapped Logo renders (h-* per size)
    const box = {
      sm: { wrap: "h-7 w-7", svg: "h-8 w-8 -ml-0.5" },
      md: { wrap: "h-9 w-9", svg: "h-11 w-11 -ml-1" },
      lg: { wrap: "h-14 w-14", svg: "h-[4.5rem] w-[4.5rem] -ml-2" },
      xl: { wrap: "h-20 w-20", svg: "h-24 w-24 -ml-2" },
    }[size];

    const line = isDark ? "#F5C242" : "#A87408";
    const spark = isDark ? "#FFE9B0" : "#C98F14";
    const lineDim = isDark ? "rgba(245,197,66,0.5)" : "rgba(168,116,8,0.5)";
    const nodeCore = isDark ? "#FFF3D0" : "#FFEFC0";
    const halo = isDark ? "rgba(245,197,66,0.24)" : "rgba(176,122,10,0.16)";

    return (
      <span className="iv-constellation relative inline-flex items-center" data-cursor="Back to the light">
        {/* scoped style block - hides whatever bulb artwork the inner Logo
            renders, without ever touching Logo.tsx itself */}
        <style>{`
          .iv-constellation > .iv-logo-swap img {
            opacity: 0 !important;
          }
          .iv-constellation .iv-cnode {
            animation: iv-node-twinkle 3.6s ease-in-out infinite;
            transform-origin: center;
            transform-box: fill-box;
          }
          .iv-constellation .iv-cline {
            stroke-dasharray: 260;
            stroke-dashoffset: 260;
            animation: iv-line-draw 1.1s cubic-bezier(0.22, 1, 0.36, 1) forwards;
          }
          .iv-constellation .iv-cspark {
            stroke-dasharray: 34 226;
            stroke-dashoffset: 260;
            opacity: 0;
            animation:
              iv-line-draw 1.1s cubic-bezier(0.22, 1, 0.36, 1) forwards,
              iv-spark-run 4.6s linear infinite;
          }
          .iv-constellation:hover .iv-cnode {
            animation-duration: 1.6s;
          }
          .iv-constellation:hover .iv-cglow {
            animation-duration: 1.4s;
          }
          .iv-cglow {
            animation: iv-logo-breathe 5s ease-in-out infinite;
          }
          @keyframes iv-node-twinkle {
            0%, 100% { opacity: 0.75; }
            50% { opacity: 1; }
          }
          @keyframes iv-line-draw {
            to { stroke-dashoffset: 0; }
          }
          /* the travelling light: a short bright dash riding the filament */
          @keyframes iv-spark-run {
            0% { stroke-dashoffset: 260; opacity: 0; }
            8% { opacity: 1; }
            92% { opacity: 1; }
            100% { stroke-dashoffset: -260; opacity: 0; }
          }
          @keyframes iv-logo-breathe {
            0%, 100% { opacity: 0.75; transform: scale(1); }
            50% { opacity: 1; transform: scale(1.06); }
          }
          @media (prefers-reduced-motion: reduce) {
            .iv-constellation .iv-cnode,
            .iv-constellation:hover .iv-cnode { animation: none; opacity: 1; }
            .iv-constellation .iv-cline { animation-duration: 0.01s; animation-delay: 0s !important; }
            .iv-constellation .iv-cspark { animation: iv-line-draw 0.01s forwards; opacity: 0; }
            .iv-constellation .iv-cglow { animation: none; opacity: 0.9; }
          }
        `}</style>

        {/* the untouched Logo - supplies behaviour + wordmark; its img is hidden above */}
        <span className="iv-logo-swap relative inline-flex">
          <Logo showText={showText} size={size} />
        </span>

        {/* the constellation bulb overlay - sits exactly on the hidden artwork box */}
        <span className={`pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 ${box.svg}`} aria-hidden="true">
          <span className={`iv-cglow absolute inset-[-30%] rounded-full ${box.wrap}`} style={{ background: `radial-gradient(circle, ${halo} 0%, transparent 68%)` }} />
          <svg
            viewBox={`0 0 ${BULB_IMG_W} ${BULB_IMG_H}`}
            className="relative h-full w-full"
            fill="none"
            style={{ overflow: "visible" }}
          >
            {BULB_EDGES.map(([a, b], i) => {
              const [ax, ay] = BULB_NODES[a];
              const [bx, by] = BULB_NODES[b];
              const isSpark = i % 7 === 3; // a handful of lit filaments
              return (
                <line
                  key={`e${i}`}
                  className={isSpark ? "iv-cspark" : "iv-cline"}
                  x1={ax * BULB_IMG_W}
                  y1={ay * BULB_IMG_H}
                  x2={bx * BULB_IMG_W}
                  y2={by * BULB_IMG_H}
                  stroke={isSpark ? spark : line}
                  strokeOpacity={isSpark ? 0.95 : 0.88}
                  strokeWidth={isSpark ? 7 : 8}
                  strokeLinecap="round"
                  style={{ animationDelay: `${0.12 + (i / BULB_EDGES.length) * 0.85}s, ${(i % 9) * 0.52}s` }}
                />
              );
            })}
            {BULB_NODES.map(([x, y], i) => {
              const cx = x * BULB_IMG_W;
              const cy = y * BULB_IMG_H;
              return (
                <g key={`n${i}`}>
                  <circle cx={cx} cy={cy} r={15} fill={lineDim} />
                  <circle
                    className="iv-cnode"
                    cx={cx} cy={cy}
                    r={10}
                    fill={nodeCore}
                    style={{ animationDelay: `${(i % 9) * 0.42}s` }}
                  />
                </g>
              );
            })}
          </svg>
        </span>
      </span>
    );
  },
);
LogoConstellation.displayName = "LogoConstellation";

export default LogoConstellation;

/**
 * BulbMark - the constellation bulb alone, as an inline icon (AI helper
 * tiles etc.). Same mesh as the emblem, no text, no wrapper. This lives
 * here instead of Logo.tsx so pages never depend on Logo.tsx exports.
 */
export function BulbMark({ className = "h-9 w-9" }: { className?: string }) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const line = isDark ? "#F5C242" : "#A87408";
  const nodeCore = isDark ? "#FFF3D0" : "#FFEFC0";
  return (
    <svg
      viewBox={`0 0 ${BULB_IMG_W} ${BULB_IMG_H}`}
      className={`${className} object-contain select-none`}
      fill="none"
      role="img"
      aria-label="Invenity constellation bulb"
      style={{ overflow: "visible" }}
    >
      {BULB_EDGES.map(([a, b], i) => {
        const [ax, ay] = BULB_NODES[a];
        const [bx, by] = BULB_NODES[b];
        return (
          <line
            key={`e${i}`}
            x1={ax * BULB_IMG_W}
            y1={ay * BULB_IMG_H}
            x2={bx * BULB_IMG_W}
            y2={by * BULB_IMG_H}
            stroke={line}
            strokeOpacity={0.88}
            strokeWidth={8}
            strokeLinecap="round"
          />
        );
      })}
      {BULB_NODES.map(([x, y], i) => (
        <circle
          key={`n${i}`}
          cx={x * BULB_IMG_W}
          cy={y * BULB_IMG_H}
          r={10.5}
          fill={nodeCore}
        />
      ))}
    </svg>
  );
}
