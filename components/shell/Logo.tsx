export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-semibold tracking-[0.18em] ${className}`}>
      <svg viewBox="0 0 32 32" className="h-6 w-6" aria-hidden="true">
        <rect x="3" y="9" width="26" height="19" rx="2" fill="#7a5636" />
        <rect x="3" y="9" width="26" height="4" fill="#5d4029" />
        <rect x="7" y="4" width="18" height="18" rx="1" fill="#f0eee7" transform="rotate(-8 16 13)" />
        <circle cx="16" cy="13" r="5" fill="#111213" transform="rotate(-8 16 13)" />
        <circle cx="16" cy="13" r="1.8" fill="#cd764b" />
        <rect x="12" y="20" width="8" height="2.2" rx="1.1" fill="#2a1d12" />
      </svg>
      <span>
        CR<span className="text-amber">4</span>TES
      </span>
    </span>
  );
}
