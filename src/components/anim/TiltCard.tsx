import { useRef, type ReactNode, type MouseEvent } from "react";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";

/**
 * The 3D motion card - animation #2 from the reference video. The card
 * tilts toward the cursor with a spring, and a soft gold spotlight
 * (animation #7's hover language) follows the pointer across its surface.
 *
 * Zero re-renders: the tilt lives entirely in motion values, so React
 * never repaints while the mouse moves.
 */
export default function TiltCard({
  children,
  className = "",
  max = 9,
}: {
  children: ReactNode;
  className?: string;
  max?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const px = useMotionValue(0.5);
  const py = useMotionValue(0.5);

  const sx = useSpring(px, { stiffness: 220, damping: 18, mass: 0.6 });
  const sy = useSpring(py, { stiffness: 220, damping: 18, mass: 0.6 });

  const rotateX = useTransform(sy, [0, 1], [max, -max]);
  const rotateY = useTransform(sx, [0, 1], [-max, max]);

  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width;
    const ny = (e.clientY - r.top) / r.height;
    px.set(Math.min(1, Math.max(0, nx)));
    py.set(Math.min(1, Math.max(0, ny)));
    el.style.setProperty("--mx", `${Math.round(nx * 100)}%`);
    el.style.setProperty("--my", `${Math.round(ny * 100)}%`);
  };

  const onLeave = () => {
    px.set(0.5);
    py.set(0.5);
  };

  return (
    <motion.div
      ref={ref}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      style={{ rotateX, rotateY, transformPerspective: 900 }}
      className={`tilt-card ${className}`}
    >
      {children}
    </motion.div>
  );
}
