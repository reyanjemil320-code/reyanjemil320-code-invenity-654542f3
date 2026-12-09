import { useCanvas, rgba } from "./useCanvas";

interface GoldVortexProps {
  className?: string;
  /** Ring count of the tunnel (default 7). */
  rings?: number;
  /** Gold dust particle count (default 90). */
  dust?: number;
}

/**
 * Signature background: a slow vortex of concentric golden rings rotating
 * around a breathing glowing core, with gold dust drifting inward.
 * Inspired by the composites.archi tunnel hero - rebuilt for Obsidian & Gold.
 */
export default function GoldVortex({ className = "", rings = 7, dust = 90 }: GoldVortexProps) {
  const ref = useCanvas(
    (w, h) => {
      const cx = w / 2;
      const cy = h * 0.54;
      const maxR = Math.max(w, h) * 0.62;

      const motes = Array.from({ length: dust }, () => ({
        a: Math.random() * Math.PI * 2,
        r: maxR * (0.25 + Math.random() * 0.75),
        s: 0.12 + Math.random() * 0.35,
        w: Math.random() < 0.25 ? 2.2 : 1.1,
        spin: (Math.random() - 0.5) * 0.004,
      }));

      return (ctx, t) => {
        ctx.clearRect(0, 0, w, h);

        // --- concentric tunnel rings, alternating direction ---
        for (let i = 0; i < rings; i++) {
          const p = i / (rings - 1 || 1);
          const r = maxR * (0.22 + p * 0.78);
          const dir = i % 2 === 0 ? 1 : -1;
          const rot = t * 0.05 * dir + i * 0.7;
          const alpha = 0.05 + (1 - p) * 0.09;
          const squash = 0.42 + p * 0.16;

          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(rot * 0.35);
          ctx.beginPath();
          ctx.ellipse(0, 0, r, r * squash, 0, 0, Math.PI * 2);
          ctx.strokeStyle = rgba("#F5C242", alpha);
          ctx.lineWidth = 1 + (1 - p) * 1.2;
          ctx.stroke();
          // faint second rim for depth
          ctx.beginPath();
          ctx.ellipse(0, 0, r * 0.985, r * squash * 0.985, 0, 0, Math.PI * 2);
          ctx.strokeStyle = rgba("#FFF3C4", alpha * 0.35);
          ctx.lineWidth = 0.6;
          ctx.stroke();
          ctx.restore();
          void rot;
        }

        // --- breathing core ---
        const pulse = 0.5 + 0.5 * Math.sin(t * 0.9);
        const coreR = Math.min(w, h) * (0.10 + pulse * 0.012);
        const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR * 3.2);
        glow.addColorStop(0, rgba("#FFF7DB", 0.30 + pulse * 0.10));
        glow.addColorStop(0.35, rgba("#F5C242", 0.13 + pulse * 0.05));
        glow.addColorStop(1, rgba("#F5C242", 0));
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, cy, coreR * 3.2, 0, Math.PI * 2);
        ctx.fill();

        const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR);
        core.addColorStop(0, rgba("#FFFDF0", 0.85));
        core.addColorStop(0.6, rgba("#FFE29A", 0.45));
        core.addColorStop(1, rgba("#F5C242", 0));
        ctx.fillStyle = core;
        ctx.beginPath();
        ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
        ctx.fill();

        // --- gold dust spiraling inward ---
        for (const m of motes) {
          m.a += m.spin + 0.0016;
          m.r -= m.s;
          if (m.r < maxR * 0.16) {
            m.r = maxR;
            m.a = Math.random() * Math.PI * 2;
          }
          const x = cx + Math.cos(m.a) * m.r;
          const y = cy + Math.sin(m.a) * m.r * 0.72;
          const fade = Math.min(1, (m.r / maxR) * 1.4);
          ctx.beginPath();
          ctx.arc(x, y, m.w, 0, Math.PI * 2);
          ctx.fillStyle = rgba("#F5C242", 0.36 * fade);
          ctx.fill();
        }
      };
    },
    [rings, dust],
    1.5,
  );

  return <canvas ref={ref} className={`h-full w-full ${className}`} aria-hidden="true" />;
}
