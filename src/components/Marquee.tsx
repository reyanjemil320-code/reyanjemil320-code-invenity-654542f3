/**
 * Twin ticker rows - the marquee from the reference video, upgraded to the
 * 3D MOTION shot: both rows lean back on a shared perspective plane and
 * slide in opposite directions, so the wall of words recedes into depth
 * like the Slosh Seltzers wall. Both loop seamlessly and crawl slowly
 * (instead of freezing solid) under prefers-reduced-motion.
 */

const ROW_ONE = ["Join us", "Vote on ideas", "Collaborate", "Build the future"];
const ROW_TWO = ["Inventor's club", "The Network", "Spark Arena", "AI Brainstorm"];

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
                  className={`text-4xl font-extrabold uppercase leading-none tracking-tight md:text-6xl ${
                    gold ? "gold-text" : "text-foreground"
                  }`}
                >
                  {item}
                </span>
                <span className="mx-6 text-2xl text-accent md:mx-10 md:text-4xl" aria-hidden="true">
                  &#10022;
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
    <div className={`marquee-3d relative overflow-hidden py-10 md:py-14 ${className}`} aria-label="Invenity highlights">
      <div className="flex flex-col gap-4 md:gap-6">
        <TickerRow items={ROW_ONE} />
        <TickerRow items={ROW_TWO} gold reverse />
      </div>
    </div>
  );
}
