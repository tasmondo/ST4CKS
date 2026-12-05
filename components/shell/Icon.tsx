const P: Record<string, string> = {
  crate: "M3 9h18v11H3zM3 9l2-4h14l2 4M9 13h6",
  archive: "M4 5h16v4H4zM5 9v10h14V9M10 13h4",
  deck: "M3 5h18v14H3zM11 12m-5 0a5 5 0 1 0 10 0a5 5 0 1 0-10 0M11 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0-2 0M18 7v8",
  heart: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z",
  cog: "M12 15a3 3 0 1 0 0-6a3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3a1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5a1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8a1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5a1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  play: "M8 5v14l11-7z",
  pause: "M7 5h4v14H7zM13 5h4v14h-4z",
  plus: "M12 5v14M5 12h14",
  check: "M5 12l5 5L20 7",
  prev: "M6 5v14M18 5L8 12l10 7z",
  next: "M18 5v14M6 5l10 7L6 19z",
  eject: "M5 17h14M12 5l7 8H5z",
  flip: "M4 12a8 8 0 0 1 14-5l2-2v6h-6l2.3-2.3A6 6 0 0 0 6 12M20 12a8 8 0 0 1-14 5l-2 2v-6h6l-2.3 2.3A6 6 0 0 0 18 12",
  close: "M6 6l12 12M18 6L6 18",
  download: "M12 4v11M7 10l5 5l5-5M5 20h14",
  external: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  volume: "M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6",
  search: "M11 18a7 7 0 1 0 0-14a7 7 0 0 0 0 14zM21 21l-5-5",
  heartFill: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z",
};

export function Icon({ name, className = "h-5 w-5", filled = false }: { name: keyof typeof P | string; className?: string; filled?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={filled ? 0 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name] ?? ""} />
    </svg>
  );
}
