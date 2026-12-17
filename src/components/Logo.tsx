import { forwardRef, useId } from "react";
import { useNavigate } from "react-router-dom";

interface LogoProps {
  showText?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
}

/**
 * INVENITY emblem — a crisp vector mark drawn in pure SVG: the golden
 * neural-network lightbulb. No bitmap, so it is razor sharp on every
 * screen and every size: navbar, footer, home hero, auth pages.
 *
 * Anatomy (48 x 64 box):
 *   - glass: a rounded bulb silhouette with a gold gradient stroke
 *   - filament web: the triangulated neural mesh (nodes + synapses)
 *   - base: three screw threads and the contact tip
 *   - glow: a soft radial halo behind the glass
 */
const W = 48;
const H = 64;

// glass outline: bulb circle meets a tapered neck, closed flat at the base
const GLASS =
  "M24 6 C33.4 6 41 13.6 41 23 C41 29.2 37.6 33.4 34.4 36.8 C32.6 38.7 31.5 40.3 31.5 42 L16.5 42 C16.5 40.3 15.4 38.7 13.6 36.8 C10.4 33.4 7 29.2 7 23 C7 13.6 14.6 6 24 6 Z";

export const Logo = forwardRef<HTMLButtonElement, LogoProps>(
  ({ showText = true, size = "md" }, ref) => {
    const navigate = useNavigate();
    const gradId = useId().replace(/[:]/g, "");
    const glowId = useId().replace(/[:]/g, "");

    const sizeMap = {
      sm: { box: "h-7", text: "text-base" },
      md: { box: "h-9", text: "text-xl" },
      lg: { box: "h-16", text: "text-2xl" },
      xl: { box: "h-full max-h-24", text: "text-4xl" },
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

        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="Invenity golden neural-network lightbulb"
          className={`iv-bulb ${sizeMap[size].box} w-auto select-none transition-transform duration-500 group-hover:scale-105`}
        >
          <defs>
            <linearGradient id={`gold-${gradId}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFE9A8" />
              <stop offset="45%" stopColor="#F5C542" />
              <stop offset="100%" stopColor="#C9962A" />
            </linearGradient>
            <radialGradient id={`halo-${glowId}`} cx="50%" cy="38%" r="55%">
              <stop offset="0%" stopColor="#F5C542" stopOpacity="0.30" />
              <stop offset="70%" stopColor="#F5C542" stopOpacity="0.10" />
              <stop offset="100%" stopColor="#F5C542" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* soft halo behind the glass */}
          <ellipse cx="24" cy="26" rx="20" ry="23" fill={`url(#halo-${glowId})`} />

          {/* neural filament web inside the glass */}
          <g stroke={`url(#gold-${gradId})`} strokeWidth={0.8} strokeLinecap="round" opacity={0.75}>
            <path d="M24 12 L31 18 L28 26 L18 24 L24 12 M31 18 L36 24 M28 26 L34 31 M18 24 L14 31 M18 24 L24 30 L28 26 M24 30 L31 36 M24 30 L18 36" fill="none" />
          </g>
          <g fill={`url(#gold-${gradId})`}>
            {[[24, 12], [31, 18], [28, 26], [18, 24], [36, 24], [34, 31], [14, 31], [24, 30], [31, 36], [18, 36]].map(
              ([cx, cy], i) => (
                <circle key={i} cx={cx} cy={cy} r={1.15} />
              ),
            )}
          </g>

          {/* glass outline on top so the web reads inside the bulb */}
          <path d={GLASS} fill="none" stroke={`url(#gold-${gradId})`} strokeWidth={2.2} strokeLinejoin="round" />

          {/* screw base — three threads + contact tip */}
          <g stroke={`url(#gold-${gradId})`} strokeWidth={1.8} strokeLinecap="round">
            <line x1="15.5" y1="45.5" x2="32.5" y2="45.5" />
            <line x1="16.5" y1="49" x2="31.5" y2="49" />
            <line x1="18" y1="52.5" x2="30" y2="52.5" />
          </g>
          <path d="M21.5 55.5 L26.5 55.5 L25.2 59 L22.8 59 Z" fill={`url(#gold-${gradId})`} />
        </svg>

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
