/** Visible marker on every simulated element (demo mode only). */
export function SimulatedBadge({ className = "" }: { className?: string }) {
  return (
    <span className={`tag shrink-0 rounded border border-[#5b4a7d] px-1.5 py-0.5 text-[#b9a3e3] ${className}`} title="Simulated in this browser: nothing is sent to any external service" data-testid="simulated-badge">
      Simulated
    </span>
  );
}
