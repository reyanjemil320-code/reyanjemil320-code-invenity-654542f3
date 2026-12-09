import { useCanvas, rgba } from "../vfx/useCanvas";

interface GoldContoursProps {
  className?: string;
  /** Number of sweeping contour arcs (default 6). */
  lines?: number;
}

/**
 * Hero backdrop: slow topographic contour arcs sweeping across the screen -
 * the "MAKE IT A PARADOX" curved-line effect, tinted gold and whisper-quiet
 * so it layers cleanly under particles and content.
 */
export default function GoldContours({ className = "", lines = 6 }: GoldContoursProps) {
  const ref = useCanvas(
    (w, h) => {
      const rows = Array.from({ length: lines }, (_, i) => ({
        y: h * (0.18 + (i / Math.max(1, lines - 1)) * 0.66),
        amp: h * (0.05 + (i % 3) * 0.028),
        k: 1.6 + (i % 4) * 0.55,
        speed: 0.14 + (i % 5) * 0.05,
        phase: i * 1.3,
        alpha: 0.05 + (i % 2) * 0.025,
        hue: i % 3 === 0 ? "#FFF3C4" : "#F5C242",
      }));

      return (ctx, t) => {
        ctx.clearRect(0, 0, w, h);
        for (const r of rows) {
          ctx.beginPath();
          for (let x = -20; x <= w + 20; x += 14) {
            const y =
              r.y +
              Math.sin(x / (w / r.k) + t * r.speed + r.phase) * r.amp +
              Math.sin(x / (w / (r.k * 0.5)) - t * r.speed * 0.6) * r.amp * 0.4;
            if (x === -20) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = rgba(r.hue, r.alpha);
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      };
    },
    [lines],
    1.2,
  );

  return <canvas ref={ref} className={`h-full w-full ${className}`} aria-hidden="true" />;
}
