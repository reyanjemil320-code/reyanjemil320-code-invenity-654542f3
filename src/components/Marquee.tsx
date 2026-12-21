/**
 * Twin ticker rows - the marquee from the reference video, compact cut:
 * smaller type, tighter stars and a slimmer strip, so it accents the page
 * instead of dominating it. Both rows loop seamlessly and crawl slowly
 * (instead of freezing solid) under prefers-reduced-motion.
 */

const ROW_ONE = ["Join us", "Vote on ideas", "Collaborate", "Build the future"];
const ROW_TWO = ["Inventor's club", "The Network", "Invention Arena", "AI Brainstorm"];

function TickerRow({
  items,
  gold = false,
  reverse = false,
}: {
  items: string[];
  gold?: boolean;
  reverse?: boolean;
}) {
  // Repeat the sequence enough times that one copy always overflows the
  // viewport, then render that group twice: sliding the track by -50%
  // lands exactly on the start of the second copy, so the loop is seamless.
  const group = Array.from({ length: 3 }, () => items).flat();

  return (
    <div className="marquee-row flex select-none overflow-hidden">
      <div className={`marquee-track flex w-max items-center ${reverse ? "marquee-reverse" : ""}`}>
        {[0, 1].map((copy) => (
          <div key={copy} className="flex items-center" aria-hidden={copy === 1}>
            {group.map((item, i) => (
              <span key={`${copy}-${i}`} className="flex items-center whitespace-nowrap">
                <span
                  className={`text-base font-extrabold uppercase leading-none tracking-tight md:text-lg ${
                    gold ? "gold-text" : "text-foreground"
                  }`}
                >
                  {item}
                </span>
                <span className="mx-3 text-xs text-accent md:mx-4 md:text-sm" aria-hidden="true">
                  &middot;
                </span>
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Marquee({ className = "" }: { className?: string }) {
  return (
    <div className={`marquee-3d relative overflow-hidden py-4 md:py-5 ${className}`} aria-label="Invenity highlights">
      <div className="flex flex-col gap-2 md:gap-2.5">
        <TickerRow items={ROW_ONE} />
        <TickerRow items={ROW_TWO} gold reverse />
      </div>
    </div>
  );
}
