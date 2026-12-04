import { Lightbulb, Network, Brain, Rocket, Zap } from "lucide-react";

/**
 * The planetary system around the emblem, straight from the reference
 * artwork: one wide dashed gold orbit with the five icon tiles sitting on
 * it at the exact spots the artwork puts them (lightning top, rocket
 * top-left, bulb right, brain bottom-left, hierarchy bottom), plus a
 * faint inner ring and the tiny deco ring top-left. Tiles hold their
 * positions and gently bob - the dashes themselves keep drifting, so the
 * system never freezes.
 */
const satellites = [
  { icon: Zap, label: "Spark Arena", angle: 20 },
  { icon: Rocket, label: "Launch", angle: 308 },
  { icon: Lightbulb, label: "Ideas", angle: 93 },
  { icon: Brain, label: "AI Brainstorm", angle: 236 },
  { icon: Network, label: "The Network", angle: 165 },
];

export default function OrbitRing() {
  return (
    <div
      className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-[380px] w-[380px] [--orbit-r:190px] md:h-[560px] md:w-[560px] md:[--orbit-r:270px]"
      aria-hidden="true"
    >
      {/* wide amber bloom tinting the scene, as in the artwork */}
      <div className="absolute -inset-10 rounded-full bg-glow-radial opacity-80 blur-3xl md:-inset-16" />

      {/* outer dashed gold orbit - the artwork's signature ring */}
      <div className="orbit-dash absolute inset-0 rounded-full border border-dashed border-accent/45 md:border-accent/40" />
      {/* faint inner ring */}
      <div className="absolute left-1/2 top-1/2 h-[290px] w-[290px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-primary/15 md:h-[420px] md:w-[420px]" />

      {/* tiny deco ring top-left, like the artwork's little planet */}
      <div className="absolute -left-3 top-8 h-4 w-4 rounded-full border-2 border-accent/70 md:-left-8 md:top-16 md:h-5 md:w-5" />

      {/* five icon tiles pinned to the orbit at the artwork's angles */}
      {satellites.map((s, i) => {
        const Icon = s.icon;
        return (
          <span
            key={s.label}
            className="orbit-bob absolute left-1/2 top-1/2"
            style={{
              transform: `rotate(${s.angle}deg) translateY(calc(-1 * var(--orbit-r))) rotate(${-s.angle}deg) translate(-50%, -50%)`,
              animationDelay: `${i * 0.9}s`,
            } as React.CSSProperties}
          >
            <span className="orbit-tile flex h-12 w-12 items-center justify-center rounded-xl border border-primary/30 bg-card/95 text-primary shadow-card backdrop-blur-md md:h-14 md:w-14">
              <Icon className="h-5 w-5 md:h-6 md:w-6" />
            </span>
          </span>
        );
      })}
    </div>
  );
}
