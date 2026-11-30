import { forwardRef } from "react";
import { useNavigate } from "react-router-dom";
import { BULB_ART as bulbUrl } from "@/assets/bulb-art";

interface LogoProps {
  showText?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
}

/**
 * INVENITY emblem - the official golden neural-network lightbulb artwork.
 * Uses the brand image (black matte removed, transparent PNG) so it renders
 * identically everywhere: navbar, footer, home hero, auth and reset pages.
 */
export const Logo = forwardRef<HTMLButtonElement, LogoProps>(
  ({ showText = true, size = "md" }, ref) => {
    const navigate = useNavigate();

    const sizeMap = {
      sm: { img: "h-8 w-auto", text: "text-base" },
      md: { img: "h-10 w-auto", text: "text-xl" },
      lg: { img: "h-20 w-auto", text: "text-2xl" },
      xl: { img: "h-full w-auto", text: "text-4xl" },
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

        <img
          src={bulbUrl}
          alt="Invenity golden neural-network lightbulb"
          draggable={false}
          className={`iv-bulb ${sizeMap[size].img} ${size === "xl" ? "max-h-full" : ""} w-auto select-none transition-transform duration-500 ${size === "xl" ? "" : "group-hover:scale-105"}`}
        />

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
