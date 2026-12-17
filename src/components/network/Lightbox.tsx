import { useEffect } from "react";
import { X } from "lucide-react";

/**
 * Lightbox — tap any photo anywhere in the app and it opens full-screen,
 * individually, at its natural size: dark backdrop, one tap or Esc to
 * close. Media (images AND videos) adapt to the frame of what was
 * uploaded instead of being cropped into a fixed box.
 */
export function Lightbox({
  src,
  alt,
  isVideo,
  onClose,
}: {
  src: string;
  alt: string;
  isVideo?: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <button
        type="button"
        aria-label="Close"
        className="absolute right-4 top-4 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-black/60 text-white/90 transition-smooth hover:border-accent hover:text-accent"
        onClick={onClose}
      >
        <X className="h-5 w-5" />
      </button>
      {isVideo ? (
        <video
          src={src}
          controls
          autoPlay
          playsInline
          className="max-h-[88vh] max-w-full rounded-2xl border border-white/15 object-contain shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        />
      ) : (
        <img
          src={src}
          alt={alt}
          className="max-h-[88vh] max-w-full rounded-2xl border border-white/15 object-contain shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        />
      )}
    </div>
  );
}
