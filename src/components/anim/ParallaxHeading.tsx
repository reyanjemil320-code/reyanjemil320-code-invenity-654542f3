import { useRef } from "react";
import { motion, useScroll, useTransform, type MotionValue } from "framer-motion";

interface ParallaxHeadingProps {
  /** Display text - split into words that fill with gold as you scroll. */
  text: string;
  className?: string;
}

/**
 * Giant editorial display heading - the "STAND/ARDS" effect from the
 * reference video. Words start as ghost-gray, then flood with gold one by
 * one while the whole heading drifts on a parallax rail as the section
 * passes through the viewport.
 */
export default function ParallaxHeading({ text, className = "" }: ParallaxHeadingProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });
  const y = useTransform(scrollYProgress, [0, 1], [80, -80]);

  const words = text.split(" ");
  const n = Math.max(1, words.length);

  return (
    <div ref={ref} className={`relative overflow-hidden py-6 ${className}`} aria-hidden="true">
      <motion.div style={{ y }} className="select-none">
        <h2 className="text-[14vw] font-extrabold uppercase leading-[0.95] tracking-tight md:text-[10vw]">
          {words.map((word, i) => (
            <Word key={`${word}-${i}`} word={word} progress={scrollYProgress} index={i} total={n} />
          ))}
        </h2>
      </motion.div>
    </div>
  );
}

function Word({
  word,
  progress,
  index,
  total,
}: {
  word: string;
  progress: MotionValue<number>;
  index: number;
  total: number;
}) {
  const start = index / total;
  const end = (index + 0.85) / total;
  const fill = useTransform(progress, [start, end], [0, 1]);

  return (
    <span className="relative mr-[0.22em] inline-block">
      <span className="text-muted-foreground/20">{word}</span>
      <motion.span style={{ opacity: fill }} className="absolute inset-0 gold-text">
        {word}
      </motion.span>
    </span>
  );
}
