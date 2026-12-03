import { Lightbulb, Network, Brain, Rocket, Zap } from "lucide-react";

/**
 * The planetary system around the emblem, straight from the reference video:
 * a wide amber bloom, a thin solid outer ring, a dashed gold inner ring,
 * and five satellite icon tiles that slowly orbit the bulb while staying
 * upright (each tile counter-rotates against the ring's rotation).
 */
const satellites = [
  { icon: Lightbulb, label: "Ideas" },
  { icon: Network, label: "The Network" },
  { icon: Brain, label: "AI Brainstorm" },
  { icon: Rocket, label: "Launch" },
  { icon: Zap, label: "Spark Arena" },
];

export default function OrbitRing() {
  return (
    <div
      className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-[380px] w-[380px] md:h-[540px] md:w-[540px] [--orbit-r:190px] md:[--orbit-r:270px]"
      aria-hidden="true"
    >
      {/* wide amber bloom tinting the scene, as in the vid */}
      <div className="absolute -inset-10 rounded-full bg-glow-radial opacity-80 blur-3xl md:-inset-16" />

      {/* outer thin solid ring - the wrapper box itself */}
      <div className="absolute inset-0 rounded-full border border-primary/15" />

      {/* inner dashed gold ring */}
      <div className="absolute left-1/2 top-1/2 h-[300px] w-[300px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-accent/30 md:h-[430px] md:w-[430px]" />

      {/* the rotating satellite ring - tiles ride it and counter-spin to stay upright */}
      <div className="orbit-ring absolute inset-0 rounded-full">
        {satellites.map((s, i) => {
          const angle = (360 / satellites.length) * i;
          const Icon = s.icon;
          return (
            <span
              key={s.label}
              className="absolute left-1/2 top-1/2"
              style={{
                transform: `translate(-50%, -50%) rotate(${angle}deg) translateY(calc(-1 * var(--orbit-r))) rotate(${-angle}deg)`,
              }}
            >
              <span className="orbit-tile flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/25 bg-card/90 text-primary shadow-card backdrop-blur-md md:h-14 md:w-14">
                <Icon className="h-5 w-5 md:h-6 md:w-6" />
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
}
