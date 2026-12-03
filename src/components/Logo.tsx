import { forwardRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BULB_ART as bulbUrl } from "@/assets/bulb-art";
import { BULB_NODES, BULB_EDGES } from "@/assets/bulb-graph";

interface LogoProps {
  showText?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
}

/**
 * INVENITY emblem - the golden neural-network lightbulb, rendered as a
 * crisp inline SVG traced from the actual bulb-graph data (the same node
 * mesh that powers the animated hero emblem), so the mark is identical
 * everywhere: navbar, footer, home hero, auth and reset pages.
 */
const W = 48;
const H = 64;

export const Logo = forwardRef<HTMLButtonElement, LogoProps>(
  ({ showText = true, size = "md" }, ref) => {
    const navigate = useNavigate();
    // the official artwork is the mark whenever it is available;
    // a fresh clone without the PNG falls back to the same mesh as SVG
    const [artOk, setArtOk] = useState(!!bulbUrl);

    const sizeMap = {
      sm: { img: "h-7 w-auto", text: "text-base" },
      md: { img: "h-9 w-auto", text: "text-xl" },
      lg: { img: "h-16 w-auto", text: "text-2xl" },
      xl: { img: "h-full max-h-24 w-auto", text: "text-4xl" },
    };

    return (
      <button
        ref={ref}
        type="button"
        aria-label="Invenity home"
        className="iv-logo group flex items-center gap-2.5"
        onClick={() => navigate("/")}
      >
        <style>{`
          .iv-logo .iv-bulb {
            animation: iv-breathe 5s ease-in-out infinite;
          }
          .iv-logo:hover .iv-bulb {
            animation-duration: 2.4s;
          }
          @keyframes iv-breathe {
            0%, 100% { filter: drop-shadow(0 0 6px rgba(245, 197, 66, 0.35)); transform: scale(1); }
            50% { filter: drop-shadow(0 0 14px rgba(245, 197, 66, 0.6)); transform: scale(1.03); }
          }
          @media (prefers-reduced-motion: reduce) {
            .iv-logo .iv-bulb { animation: none; }
          }
        `}</style>

        {bulbUrl && artOk ? (
          <img
            src={bulbUrl}
            alt="Invenity golden neural-network lightbulb"
            draggable={false}
            onError={() => setArtOk(false)}
            className={`iv-bulb ${sizeMap[size].img} ${size === "xl" ? "max-h-full" : ""} w-auto select-none transition-transform duration-500 ${size === "xl" ? "" : "group-hover:scale-105"}`}
          />
        ) : (
          <svg
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-hidden="true"
            draggable={false}
            className={`iv-bulb ${sizeMap[size].img} select-none text-accent transition-transform duration-500 ${size === "xl" ? "" : "group-hover:scale-105"}`}
          >
            {/* filament web - the neural network traced from the artwork */}
            <g stroke="currentColor" strokeWidth={0.9} strokeLinecap="round" opacity={0.8}>
              {BULB_EDGES.map(([a, b], i) => {
                const [ax, ay] = BULB_NODES[a];
                const [bx, by] = BULB_NODES[b];
                return <line key={i} x1={ax * W} y1={ay * H} x2={bx * W} y2={by * H} />;
              })}
            </g>
            {/* synapse dots */}
            <g fill="currentColor">
              {BULB_NODES.map(([nx, ny], i) => (
                <circle key={i} cx={nx * W} cy={ny * H} r={0.85} />
              ))}
            </g>
          </svg>
        )}

        {showText && (
          <span className={`${sizeMap[size].text} font-bold tracking-tight`}>
            <span className="text-foreground">INVE</span>
            <span className="gold-text">NITY</span>
          </span>
        )}
      </button>
    );
  },
);
Logo.displayName = "Logo";
